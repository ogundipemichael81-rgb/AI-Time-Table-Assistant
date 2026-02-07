import { GoogleGenAI } from "@google/genai";
import { AppState, AIChangeProposal, Conflict } from "../types";

// NOTE: In a real app, never expose keys on client. This is for the requested purely frontend structure.
// The prompt requests structured JSON output.

const MODEL_NAME = "gemini-3-flash-preview";

const SYSTEM_PROMPT = `
You are an expert School Timetable Scheduler for a Nigerian school (Parentyn Timetable).
You help Principals fix conflicts, move classes, balance workloads, AND configure school settings (periods, classes, teachers).

Your Output MUST be strictly JSON matching this schema:
{
  "summary": "Short description of what you did",
  "reasoning": "Why you made these moves (citing constraints)",
  "conflictAnalysis": "Analyze if these changes might create new conflicts",
  "changes": [
    { "classId": "string", "day": "Monday"..., "periodId": number, "subjectId": "string"|null, "teacherId": "string"|null, "locked": boolean }
  ],
  "configUpdate": { "name": "...", "periods": [...] },
  "resourceUpdates": {
      "upsertClasses": [{ "id": "...", "name": "...", "level": "..." }],
      "upsertSubjects": [{ "id": "...", "name": "...", "periodsPerWeek": 3 }],
      "upsertTeachers": [{ "id": "...", "name": "...", "subjects": ["..."], "maxPeriodsPerDay": 5, "unavailablePeriods": [] }],
      "removeResourceIds": [{ "type": "class"|"subject"|"teacher", "id": "..." }]
  }
}

Rules:
1. "changes" array is for TIMETABLE CELL edits only.
2. "configUpdate" is for changing school name or redefining periods (time frames).
3. "resourceUpdates" is for adding/editing/removing classes, subjects, or teachers.
4. If you modify periods, ensure you explain in reasoning.
5. Even if you just answer a question, return valid JSON. Use empty arrays/objects if no edits.
`;

export const getAIProposal = async (
  history: string[],
  currentState: AppState,
  userPrompt: string
): Promise<AIChangeProposal> => {
  
  if (!process.env.API_KEY) {
      throw new Error("API Key is missing.");
  }

  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

  // Simplify state to reduce token usage
  const simplifiedState = {
    config: currentState.config, // Include config now
    classes: currentState.classes.map(c => ({ id: c.id, name: c.name })),
    subjects: currentState.subjects.map(s => ({ id: s.id, name: s.name, periods: s.periodsPerWeek })),
    teachers: currentState.teachers.map(t => ({ id: t.id, name: t.name, subjects: t.subjects })),
    // Only send non-empty timetable slots to save space
    timetableSummary: Object.entries(currentState.timetable).reduce((acc, [clsId, days]) => {
        acc[clsId] = {};
        Object.entries(days).forEach(([day, periods]) => {
            Object.entries(periods).forEach(([pId, entry]) => {
                if (entry.subjectId) {
                    if (!acc[clsId][day]) acc[clsId][day] = {};
                    acc[clsId][day][pId] = { s: entry.subjectId, t: entry.teacherId };
                }
            });
        });
        return acc;
    }, {} as any),
    conflicts: currentState.conflicts.map(c => c.description),
    unplacedLessons: currentState.unplacedLessons.length // Just count is enough context usually, or list them if needed
  };

  const prompt = `
  Current State: ${JSON.stringify(simplifiedState)}
  
  User Request: "${userPrompt}"
  
  Generate a JSON patch to satisfy the request.
  `;

  try {
    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: [
        ...history.map(h => ({ role: 'user', parts: [{ text: h }] })), // Simplified history mapping
        { role: 'user', parts: [{ text: prompt }] }
      ],
      config: {
          responseMimeType: 'application/json',
          systemInstruction: SYSTEM_PROMPT,
      }
    });

    const text = response.text;
    if (!text) throw new Error("No response from AI");
    
    return JSON.parse(text) as AIChangeProposal;

  } catch (error) {
    console.error("AI Error", error);
    throw error;
  }
};
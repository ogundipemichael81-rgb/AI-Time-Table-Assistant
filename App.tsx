import React, { useState } from 'react';
import SetupWizard from './components/SetupWizard';
import TimetableGrid from './components/TimetableGrid';
import AIAssistant from './components/AIAssistant';
import { generateTimetable, validateTimetable } from './services/scheduler';
import { exportToExcel, exportToWord } from './services/exportService';
import { AppState, ClassGroup, Subject, Teacher, ScheduleEntry, DayOfWeek, AuditLogEntry, UnplacedLesson, AIChangeProposal, DAYS } from './types';

// --- Initial Seed Data ---
const SEED_PERIODS = [
  { id: 1, label: '08:00 - 08:40', isBreak: false, startTime: '08:00', endTime: '08:40' },
  { id: 2, label: '08:40 - 09:20', isBreak: false, startTime: '08:40', endTime: '09:20' },
  { id: 3, label: '09:20 - 10:00', isBreak: false, startTime: '09:20', endTime: '10:00' },
  { id: 99, label: 'Long Break', isBreak: true, startTime: '10:00', endTime: '10:30' },
  { id: 4, label: '10:30 - 11:10', isBreak: false, startTime: '10:30', endTime: '11:10' },
  { id: 5, label: '11:10 - 11:50', isBreak: false, startTime: '11:10', endTime: '11:50' },
  { id: 6, label: '11:50 - 12:30', isBreak: false, startTime: '11:50', endTime: '12:30' },
];

const SEED_CLASSES: ClassGroup[] = [
    { id: 'jss1a', name: 'JSS 1A', level: 'Secondary' },
    { id: 'jss2a', name: 'JSS 2A', level: 'Secondary' },
];

const SEED_SUBJECTS: Subject[] = [
    { id: 'mat', name: 'Mathematics', periodsPerWeek: 5 },
    { id: 'eng', name: 'English Language', periodsPerWeek: 5 },
    { id: 'bas', name: 'Basic Science', periodsPerWeek: 3 },
    { id: 'sos', name: 'Social Studies', periodsPerWeek: 3 },
    { id: 'bus', name: 'Business Studies', periodsPerWeek: 3 },
];

const SEED_TEACHERS: Teacher[] = [
    { id: 't1', name: 'Mr. Okafor', subjects: ['mat', 'bas'], maxPeriodsPerDay: 5, unavailablePeriods: [] },
    { id: 't2', name: 'Mrs. Adebayo', subjects: ['eng', 'sos'], maxPeriodsPerDay: 5, unavailablePeriods: [] },
    { id: 't3', name: 'Mr. Musa', subjects: ['bus', 'mat'], maxPeriodsPerDay: 4, unavailablePeriods: [] },
];

const initialState: AppState = {
  config: { name: 'Parentyn Model School', type: 'Secondary', periods: SEED_PERIODS },
  classes: SEED_CLASSES,
  subjects: SEED_SUBJECTS,
  teachers: SEED_TEACHERS,
  timetable: {},
  conflicts: [],
  constraints: { maxConsecutivePeriods: 2, maxPeriodsPerDay: 8 },
  auditLogs: [],
  unplacedLessons: []
};

type Tab = 'setup' | 'generate' | 'class_view' | 'teacher_view' | 'conflicts' | 'export';

function App() {
  const [state, setState] = useState<AppState>(initialState);
  const [history, setHistory] = useState<AppState[]>([]);
  const [activeTab, setActiveTab] = useState<Tab>('class_view');
  
  // Selection State
  const [selectedClassId, setSelectedClassId] = useState<string>(SEED_CLASSES[0]?.id || '');
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>(SEED_TEACHERS[0]?.id || '');
  
  const [notification, setNotification] = useState<string | null>(null);

  // Helper to save history before major changes
  const saveToHistory = () => {
      setHistory(prev => [...prev.slice(-9), JSON.parse(JSON.stringify(state))]); // Keep last 10 states
  };

  const handleUndo = () => {
      if (history.length === 0) return;
      const previousState = history[history.length - 1];
      setHistory(prev => prev.slice(0, -1));
      setState(previousState);
      
      // Log undo action
      const undoLog: AuditLogEntry = {
          id: Date.now().toString(),
          timestamp: new Date().toISOString(),
          action: 'UNDO',
          details: 'Reverted to previous state'
      };
      setState(prev => ({...prev, auditLogs: [undoLog, ...prev.auditLogs]}));
      setNotification("Action undone");
      setTimeout(() => setNotification(null), 2000);
  };

  // Update logic helper with logging support
  const updateState = (updates: Partial<AppState>, log?: { action: AuditLogEntry['action'], details: string }, skipHistory?: boolean) => {
    if (!skipHistory) saveToHistory();
    
    setState(prev => {
        const next = { ...prev, ...updates };
        
        // Recalculate conflicts if grid or resources changed
        if (updates.timetable || updates.teachers || updates.classes || updates.config) {
            next.conflicts = validateTimetable(next);
        }
        
        if (log) {
            const entry: AuditLogEntry = {
                id: Date.now().toString(),
                timestamp: new Date().toISOString(),
                action: log.action,
                details: log.details
            };
            next.auditLogs = [entry, ...(prev.auditLogs || [])].slice(0, 100);
        }

        return next;
    });
  };

  // Special handler for config changes that might remove periods
  const handleConfigUpdate = (data: Partial<AppState>, removedPeriodIds?: number[]) => {
      let nextState = { ...state, ...data };
      
      if (removedPeriodIds && removedPeriodIds.length > 0) {
          // Find lessons in removed periods and move to unplaced
          const newUnplaced: UnplacedLesson[] = [...(state.unplacedLessons || [])];
          const newTimetable = { ...state.timetable };

          state.classes.forEach(c => {
              DAYS.forEach(d => {
                  removedPeriodIds.forEach(pId => {
                      const entry = state.timetable[c.id]?.[d]?.[pId];
                      if (entry && entry.subjectId) {
                          newUnplaced.push({
                              id: `unplaced_${Date.now()}_${Math.random()}`,
                              classId: c.id,
                              subjectId: entry.subjectId,
                              teacherId: entry.teacherId,
                              originalDay: d,
                              originalPeriodId: pId,
                              reason: "Period removed from configuration"
                          });
                          // Delete from timetable
                          if (newTimetable[c.id] && newTimetable[c.id][d]) {
                              delete newTimetable[c.id][d][pId];
                          }
                      }
                  });
              });
          });
          
          nextState.timetable = newTimetable;
          nextState.unplacedLessons = newUnplaced;
      }

      updateState(nextState, { action: 'CONFIG_CHANGE', details: 'Updated school configuration' });
  };

  const handleGenerate = (preserveLocked: boolean) => {
      const newSchedule = generateTimetable(state, preserveLocked);
      updateState(
          { timetable: newSchedule },
          { action: 'AUTO_GENERATE', details: preserveLocked ? 'Generated (preserved locks)' : 'Regenerated all' }
      );
      setNotification("Timetable regenerated!");
      setTimeout(() => setNotification(null), 3000);
      setActiveTab('class_view');
  };

  const handleCellUpdate = (classId: string, day: DayOfWeek, periodId: number, changes: Partial<ScheduleEntry>) => {
      const newTimetable = { ...state.timetable };
      if (!newTimetable[classId]) newTimetable[classId] = {};
      if (!newTimetable[classId][day]) newTimetable[classId][day] = {};
      
      newTimetable[classId][day][periodId] = {
          ...newTimetable[classId][day][periodId],
          ...changes
      } as ScheduleEntry;

      const subName = state.subjects.find(s => s.id === (changes.subjectId || newTimetable[classId][day][periodId].subjectId))?.name || 'Subject';

      updateState(
          { timetable: newTimetable },
          { action: 'MANUAL_EDIT', details: `Moved ${subName} in ${state.classes.find(c => c.id === classId)?.name} to ${day} P${periodId}` }
      );
  };

  const handleClearCell = (classId: string, day: DayOfWeek, periodId: number) => {
    const newTimetable = { ...state.timetable };
    if (newTimetable[classId]?.[day]) {
        delete newTimetable[classId][day][periodId];
    }
    updateState(
        { timetable: newTimetable },
        { action: 'CLEAR', details: `Cleared slot for ${state.classes.find(c => c.id === classId)?.name} at ${day} P${periodId}` }
    );
  };

  const handleAIApply = (proposal: AIChangeProposal) => {
      saveToHistory();
      
      const newTimetable = JSON.parse(JSON.stringify(state.timetable));
      let newConfig = { ...state.config };
      let newClasses = [...state.classes];
      let newSubjects = [...state.subjects];
      let newTeachers = [...state.teachers];

      // 1. Apply Config Changes
      if (proposal.configUpdate) {
          newConfig = { ...newConfig, ...proposal.configUpdate };
      }

      // 2. Apply Resource Updates
      if (proposal.resourceUpdates) {
          // Classes
          proposal.resourceUpdates.upsertClasses?.forEach(c => {
              const idx = newClasses.findIndex(curr => curr.id === c.id);
              if (idx >= 0) newClasses[idx] = c;
              else newClasses.push(c);
          });
           // Subjects
           proposal.resourceUpdates.upsertSubjects?.forEach(s => {
              const idx = newSubjects.findIndex(curr => curr.id === s.id);
              if (idx >= 0) newSubjects[idx] = s;
              else newSubjects.push(s);
          });
          // Teachers
          proposal.resourceUpdates.upsertTeachers?.forEach(t => {
              const idx = newTeachers.findIndex(curr => curr.id === t.id);
              if (idx >= 0) newTeachers[idx] = t;
              else newTeachers.push(t);
          });
          // Removals
          proposal.resourceUpdates.removeResourceIds?.forEach(item => {
              if (item.type === 'class') newClasses = newClasses.filter(x => x.id !== item.id);
              if (item.type === 'subject') newSubjects = newSubjects.filter(x => x.id !== item.id);
              if (item.type === 'teacher') newTeachers = newTeachers.filter(x => x.id !== item.id);
          });
      }

      // 3. Apply Timetable Changes
      if (proposal.changes) {
          proposal.changes.forEach(change => {
              const { classId, day, periodId, subjectId, teacherId, locked } = change;
              if (!newTimetable[classId]) newTimetable[classId] = {}; 
              if (!newTimetable[classId][day]) newTimetable[classId][day] = {};

              if (subjectId === null) {
                  delete newTimetable[classId][day][periodId];
              } else {
                  newTimetable[classId][day][periodId] = {
                      subjectId, teacherId, locked: locked !== undefined ? locked : true
                  };
              }
          });
      }

      setState(prev => {
          const next = {
              ...prev,
              config: newConfig,
              classes: newClasses,
              subjects: newSubjects,
              teachers: newTeachers,
              timetable: newTimetable,
          };
          next.conflicts = validateTimetable(next);
          next.auditLogs = [{
              id: Date.now().toString(),
              timestamp: new Date().toISOString(),
              action: 'AI_APPLY',
              details: proposal.summary
          }, ...prev.auditLogs];
          return next;
      });

      setNotification("Changes applied successfully!");
      setTimeout(() => setNotification(null), 3000);
  };

  const downloadFile = (content: string, filename: string, type: string) => {
      const blob = new Blob([content], { type });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
  };

  const handleCSVExport = () => {
    const rows = [['Class', 'Day', 'Period', 'Time', 'Subject', 'Teacher']];
    state.classes.forEach(c => {
        const classSchedule = state.timetable[c.id];
        if(!classSchedule) return;
        Object.entries(classSchedule).forEach(([day, periods]) => {
           Object.entries(periods).forEach(([pId, entry]) => {
               const period = state.config.periods.find(p => p.id === Number(pId));
               const sub = state.subjects.find(s => s.id === entry.subjectId);
               const teacher = state.teachers.find(t => t.id === entry.teacherId);
               if(entry.subjectId) {
                   rows.push([c.name, day, period?.label || '', `${period?.startTime}-${period?.endTime}`, sub?.name || '', teacher?.name || '']);
               }
           });
        });
    });
    const csvContent = rows.map(e => e.join(",")).join("\n");
    downloadFile(csvContent, "parentyn_timetable.csv", "text/csv;charset=utf-8;");
  };

  const handleJSONExport = () => {
      downloadFile(JSON.stringify(state, null, 2), "parentyn_full_data.json", "application/json");
  };

  // --- Views ---
  
  const GenerateView = () => (
      <div className="p-8 max-w-2xl mx-auto">
          <h2 className="text-2xl font-bold mb-6 text-slate-800">Generate Timetable</h2>
          <div className="bg-white p-6 rounded-lg shadow border border-slate-200">
              <p className="mb-6 text-slate-600">
                  The AI scheduler uses a deterministic algorithm to place subjects based on teacher availability and period constraints.
              </p>
              <div className="flex flex-col gap-4">
                  <button 
                      onClick={() => handleGenerate(true)}
                      className="w-full py-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-semibold shadow-md transition-all flex items-center justify-center gap-2"
                  >
                       <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                      Generate (Keep Locked Cells)
                  </button>
                  <button 
                      onClick={() => handleGenerate(false)}
                      className="w-full py-3 bg-white border border-red-200 text-red-600 hover:bg-red-50 rounded-lg font-medium transition-all"
                  >
                      Regenerate All (Overwrite Everything)
                  </button>
              </div>
          </div>
      </div>
  );

  const ConflictsView = () => (
      <div className="p-8 max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-8 h-full overflow-hidden">
          <div className="overflow-y-auto pr-2">
            <h2 className="text-2xl font-bold mb-6 text-slate-800 flex items-center gap-3">
                Conflicts & Issues
                <span className={`text-sm px-3 py-1 rounded-full ${state.conflicts.length > 0 ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'}`}>
                    {state.conflicts.length} Issues
                </span>
            </h2>
            
            {/* Unplaced Items Section */}
            {state.unplacedLessons && state.unplacedLessons.length > 0 && (
                <div className="mb-6 bg-orange-50 border border-orange-200 rounded-lg p-4">
                    <h3 className="font-bold text-orange-800 mb-2 flex items-center gap-2">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" /></svg>
                        Unplaced Lessons ({state.unplacedLessons.length})
                    </h3>
                    <p className="text-sm text-orange-700 mb-3">These lessons were removed due to configuration changes (e.g., deleting a period).</p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {state.unplacedLessons.map(u => (
                            <div key={u.id} className="bg-white p-2 rounded text-sm border border-orange-100 shadow-sm flex justify-between items-center">
                                <div>
                                    <div className="font-bold text-slate-700">
                                        {state.subjects.find(s => s.id === u.subjectId)?.name}
                                    </div>
                                    <div className="text-xs text-slate-500">
                                        {state.classes.find(c => c.id === u.classId)?.name} • {u.reason}
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {state.conflicts.length === 0 ? (
                <div className="p-10 text-center bg-green-50 rounded border border-green-100 text-green-700">
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-12 w-12 mx-auto mb-3" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                    <p className="font-semibold">No conflicts detected. Great job!</p>
                </div>
            ) : (
                <div className="space-y-4">
                    {state.conflicts.map(c => (
                        <div key={c.id} className="bg-white border-l-4 border-red-500 p-4 shadow-sm rounded-r flex justify-between items-start">
                            <div>
                                <div className="font-bold text-slate-800 mb-1">{c.type.replace('_', ' ')}</div>
                                <p className="text-slate-600">{c.description}</p>
                            </div>
                            <span className={`text-xs font-bold uppercase px-2 py-1 rounded ${
                                c.severity === 'high' ? 'bg-red-100 text-red-800' : 'bg-yellow-100 text-yellow-800'
                            }`}>
                                {c.severity}
                            </span>
                        </div>
                    ))}
                </div>
            )}
          </div>
          
          <div className="bg-white p-6 rounded-xl border border-slate-200 h-full flex flex-col">
              <h3 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                  Activity Log
              </h3>
              <div className="space-y-3 flex-1 overflow-y-auto pr-2">
                 {state.auditLogs && state.auditLogs.length > 0 ? (
                     state.auditLogs.map(log => (
                         <div key={log.id} className="text-sm border-b border-slate-100 pb-3 last:border-0 hover:bg-slate-50 p-2 rounded transition-colors">
                             <div className="flex justify-between text-slate-500 text-xs mb-1">
                                 <span className={`font-mono font-semibold px-2 py-0.5 rounded text-[10px] ${
                                     log.action === 'MANUAL_EDIT' ? 'bg-blue-100 text-blue-700' :
                                     log.action === 'AUTO_GENERATE' ? 'bg-purple-100 text-purple-700' :
                                     log.action === 'AI_APPLY' ? 'bg-indigo-100 text-indigo-700' :
                                     log.action === 'UNDO' ? 'bg-gray-100 text-gray-700' :
                                     'bg-slate-100'
                                 }`}>
                                     {log.action}
                                 </span>
                                 <span>{new Date(log.timestamp).toLocaleTimeString()}</span>
                             </div>
                             <div className="text-slate-700 mt-1">{log.details}</div>
                         </div>
                     ))
                 ) : (
                     <p className="text-slate-400 text-sm text-center italic mt-10">No activity recorded yet.</p>
                 )}
              </div>
          </div>
      </div>
  );

  const ExportView = () => (
      <div className="p-8 max-w-5xl mx-auto">
          <h2 className="text-2xl font-bold mb-6 text-slate-800">Export Timetable</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              
              <button onClick={() => exportToExcel(state)} className="p-6 bg-white border border-slate-200 rounded-xl hover:border-emerald-500 hover:shadow-md transition-all text-left group">
                  <div className="text-emerald-600 mb-3 group-hover:scale-110 transition-transform">
                      {/* Excel Icon */}
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                  </div>
                  <h3 className="font-bold text-slate-800 mb-1">Advanced Excel (.xlsx)</h3>
                  <p className="text-sm text-slate-500">Professional workbook with color-coded tabs for every class & teacher.</p>
              </button>

              <button onClick={() => exportToWord(state)} className="p-6 bg-white border border-slate-200 rounded-xl hover:border-blue-700 hover:shadow-md transition-all text-left group">
                  <div className="text-blue-700 mb-3 group-hover:scale-110 transition-transform">
                      {/* Word Icon */}
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                  </div>
                  <h3 className="font-bold text-slate-800 mb-1">Printable Word (.docx)</h3>
                  <p className="text-sm text-slate-500">Formatted tables ready for printing. One class per page.</p>
              </button>

              <button onClick={handleCSVExport} className="p-6 bg-white border border-slate-200 rounded-xl hover:border-slate-500 hover:shadow-md transition-all text-left group">
                  <div className="text-slate-600 mb-3 group-hover:scale-110 transition-transform">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
                  </div>
                  <h3 className="font-bold text-slate-800 mb-1">Simple CSV</h3>
                  <p className="text-sm text-slate-500">Raw data dump for basic spreadsheet editing.</p>
              </button>
              
               <button onClick={handleJSONExport} className="p-6 bg-white border border-slate-200 rounded-xl hover:border-purple-500 hover:shadow-md transition-all text-left group">
                  <div className="text-purple-600 mb-3 group-hover:scale-110 transition-transform">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" /></svg>
                  </div>
                  <h3 className="font-bold text-slate-800 mb-1">Backup Data (JSON)</h3>
                  <p className="text-sm text-slate-500">Full system backup including settings and history.</p>
              </button>
          </div>
      </div>
  );

  return (
    <div className="flex h-screen w-full font-sans">
      {/* Sidebar */}
      <div className="w-64 bg-slate-900 text-slate-300 flex flex-col shrink-0">
        <div className="p-6">
            <h1 className="text-white font-bold text-xl tracking-tight">Parentyn</h1>
            <p className="text-xs text-slate-500 mt-1">Timetable Admin</p>
        </div>
        <nav className="flex-1 px-3 space-y-1">
            {[
                { id: 'setup', label: 'Setup', icon: 'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z' },
                { id: 'generate', label: 'Generate', icon: 'M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z' },
                { id: 'class_view', label: 'Class View', icon: 'M3 10h18M3 14h18m-9-4v8m-7 0h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z' },
                { id: 'teacher_view', label: 'Teacher View', icon: 'M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z' },
                { id: 'conflicts', label: 'Conflicts', icon: 'M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z' },
                { id: 'export', label: 'Export', icon: 'M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4' },
            ].map(item => (
                <button
                    key={item.id}
                    onClick={() => setActiveTab(item.id as Tab)}
                    className={`w-full flex items-center gap-3 px-4 py-3 text-sm font-medium rounded-lg transition-colors ${
                        activeTab === item.id 
                            ? 'bg-indigo-600 text-white shadow-lg' 
                            : 'hover:bg-slate-800 text-slate-400'
                    }`}
                >
                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={item.icon} />
                    </svg>
                    {item.label}
                    {item.id === 'conflicts' && state.conflicts.length > 0 && (
                        <span className="ml-auto bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">{state.conflicts.length}</span>
                    )}
                </button>
            ))}
        </nav>
        <div className="p-4 border-t border-slate-800 text-xs text-slate-500">
            v0.1 Prototype
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 bg-slate-50">
        
        {/* Header (Minimal) */}
        <div className="h-14 bg-white border-b flex items-center px-6 justify-between">
            <div className="flex items-center gap-4">
                <span className="font-semibold text-slate-700 capitalize">{activeTab.replace('_', ' ')}</span>
                {history.length > 0 && (
                    <button 
                        onClick={handleUndo}
                        className="text-xs flex items-center gap-1 px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded transition-colors"
                        title="Undo last action"
                    >
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-3 w-3" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M9.707 16.707a1 1 0 01-1.414 0l-6-6a1 1 0 010-1.414l6-6a1 1 0 011.414 1.414L5.414 9H17a1 1 0 110 2H5.414l4.293 4.293a1 1 0 010 1.414z" clipRule="evenodd" /></svg>
                        Undo
                    </button>
                )}
            </div>
            
            {notification && (
                <div className="text-sm text-emerald-600 font-medium bg-emerald-50 px-3 py-1 rounded-full border border-emerald-100 flex items-center gap-2 animate-fade-in-down">
                     ✓ {notification}
                </div>
            )}
        </div>

        {/* Workspace */}
        <div className="flex-1 flex overflow-hidden">
            <div className="flex-1 overflow-y-auto scrollbar-hide relative">
                {activeTab === 'setup' && <SetupWizard state={state} onUpdate={(data, removed) => handleConfigUpdate(data, removed)} />}
                {activeTab === 'generate' && <GenerateView />}
                {activeTab === 'conflicts' && <ConflictsView />}
                {activeTab === 'export' && <ExportView />}
                
                {activeTab === 'class_view' && (
                    <div className="p-6">
                        <div className="flex gap-2 items-center mb-4">
                            <label className="text-sm font-medium text-slate-700">Select Class:</label>
                            <select 
                                className="border rounded p-2 text-sm bg-white min-w-[200px]"
                                value={selectedClassId}
                                onChange={(e) => setSelectedClassId(e.target.value)}
                            >
                                {state.classes.map(c => (
                                    <option key={c.id} value={c.id}>{c.name}</option>
                                ))}
                            </select>
                        </div>
                        {state.unplacedLessons.filter(u => u.classId === selectedClassId).length > 0 && (
                             <div className="mb-4 bg-orange-50 p-3 rounded border border-orange-200 text-sm flex justify-between items-center">
                                 <span className="text-orange-700">
                                     <strong>Warning:</strong> This class has {state.unplacedLessons.filter(u => u.classId === selectedClassId).length} unplaced lessons.
                                 </span>
                                 <button onClick={() => setActiveTab('conflicts')} className="text-orange-800 underline text-xs">View Details</button>
                             </div>
                        )}
                        <TimetableGrid 
                            state={state} 
                            viewMode="class"
                            selectedId={selectedClassId} 
                            onCellUpdate={handleCellUpdate}
                            onClearCell={handleClearCell}
                        />
                    </div>
                )}

                {activeTab === 'teacher_view' && (
                     <div className="p-6">
                        <div className="flex gap-2 items-center mb-4">
                            <label className="text-sm font-medium text-slate-700">Select Teacher:</label>
                            <select 
                                className="border rounded p-2 text-sm bg-white min-w-[200px]"
                                value={selectedTeacherId}
                                onChange={(e) => setSelectedTeacherId(e.target.value)}
                            >
                                {state.teachers.map(t => (
                                    <option key={t.id} value={t.id}>{t.name}</option>
                                ))}
                            </select>
                        </div>
                        <div className="bg-yellow-50 border-l-4 border-yellow-400 p-4 mb-4">
                            <p className="text-xs text-yellow-700">
                                <strong>Note:</strong> In Teacher View, you see classes assigned to this teacher. Dragging a cell moves that specific class's lesson. Cross-class swapping is restricted here for safety.
                            </p>
                        </div>
                        <TimetableGrid 
                            state={state} 
                            viewMode="teacher"
                            selectedId={selectedTeacherId} 
                            onCellUpdate={handleCellUpdate}
                            onClearCell={handleClearCell}
                        />
                    </div>
                )}
            </div>

            {/* AI Assistant (Always visible on desktop) */}
            <div className="w-[350px] border-l border-slate-200 bg-white hidden lg:block z-10 shadow-xl">
                 <AIAssistant state={state} onApplyChanges={handleAIApply} />
            </div>
        </div>
      </div>
    </div>
  );
}

export default App;
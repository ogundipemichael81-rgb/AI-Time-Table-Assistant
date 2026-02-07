import { AppState, Conflict, DAYS, ScheduleEntry, TimetableGrid, DayOfWeek, ClassGroup, Subject, Teacher, Period } from '../types';

// --- Helpers ---

const isTeacherBusy = (
  timetable: TimetableGrid,
  teacherId: string,
  day: DayOfWeek,
  periodId: number,
  excludeClassId?: string
): boolean => {
  if (!teacherId) return false;
  for (const cId in timetable) {
    if (excludeClassId && cId === excludeClassId) continue;
    const entry = timetable[cId]?.[day]?.[periodId];
    if (entry && entry.teacherId === teacherId) {
      return true;
    }
  }
  return false;
};

const getDailySubjectCount = (
    timetable: TimetableGrid,
    classId: string,
    day: DayOfWeek,
    subjectId: string
): number => {
    let count = 0;
    const daySchedule = timetable[classId]?.[day];
    if (!daySchedule) return 0;
    
    Object.values(daySchedule).forEach(entry => {
        if (entry.subjectId === subjectId) count++;
    });
    return count;
};

// --- Validation Logic ---

export const validateTimetable = (state: AppState): Conflict[] => {
  const conflicts: Conflict[] = [];
  const { timetable, teachers, classes, config } = state;

  // 1. Check Teacher Overlap (Double booking)
  DAYS.forEach((day) => {
    config.periods.forEach((period) => {
      if (period.isBreak) return;

      const teacherMap: Record<string, string[]> = {};

      classes.forEach((cls) => {
        const entry = timetable[cls.id]?.[day]?.[period.id];
        if (entry && entry.teacherId) {
            if (!teacherMap[entry.teacherId]) teacherMap[entry.teacherId] = [];
            teacherMap[entry.teacherId].push(cls.name);
        }
      });

      for (const [tId, classNames] of Object.entries(teacherMap)) {
        if (classNames.length > 1) {
          const teacher = teachers.find(t => t.id === tId);
          conflicts.push({
            id: `overlap-${tId}-${day}-${period.id}`,
            type: 'TEACHER_OVERLAP',
            description: `${teacher?.name || 'Unknown'} is in ${classNames.join(' & ')} at ${day} ${period.label}.`,
            severity: 'high',
            involvedIds: [tId],
          });
        }
      }
    });
  });

  // 2. Check Teacher Unavailable Times
  teachers.forEach(t => {
      t.unavailablePeriods.forEach(un => {
          classes.forEach(cls => {
              const entry = timetable[cls.id]?.[un.day]?.[un.periodId];
              if (entry && entry.teacherId === t.id) {
                conflicts.push({
                    id: `unavail-${t.id}-${un.day}-${un.periodId}`,
                    type: 'UNAVAILABLE',
                    description: `${t.name} is booked during unavailable time (${un.day} ${config.periods.find(p => p.id === un.periodId)?.label}).`,
                    severity: 'medium',
                    involvedIds: [t.id]
                });
              }
          })
      })
  });

  // 3. Check Consecutive Periods & Daily Limits
  classes.forEach(cls => {
      DAYS.forEach(day => {
          let consecutiveSubjectId: string | null = null;
          let consecutiveCount = 0;
          const subjectCounts: Record<string, number> = {};

          // Sort periods by time to check consecutiveness
          const sortedPeriods = [...config.periods].sort((a,b) => a.id - b.id); // Assuming ID order is Time order for prototype

          sortedPeriods.forEach(p => {
              if (p.isBreak) {
                  consecutiveSubjectId = null;
                  consecutiveCount = 0;
                  return;
              }

              const entry = timetable[cls.id]?.[day]?.[p.id];
              if (entry && entry.subjectId) {
                  // Daily Count
                  subjectCounts[entry.subjectId] = (subjectCounts[entry.subjectId] || 0) + 1;

                  // Consecutive Count
                  if (entry.subjectId === consecutiveSubjectId) {
                      consecutiveCount++;
                  } else {
                      consecutiveSubjectId = entry.subjectId;
                      consecutiveCount = 1;
                  }

                  if (consecutiveCount > (state.constraints?.maxConsecutivePeriods || 2)) {
                      const subName = state.subjects.find(s => s.id === entry.subjectId)?.name;
                      conflicts.push({
                          id: `consec-${cls.id}-${day}-${p.id}`,
                          type: 'CONSTRAINT_VIOLATION',
                          description: `${cls.name} has too many consecutive ${subName} periods on ${day}.`,
                          severity: 'low',
                          involvedIds: [cls.id]
                      });
                  }
              } else {
                  consecutiveSubjectId = null;
                  consecutiveCount = 0;
              }
          });

          // Check Daily Max (e.g. max 2 periods of Math per day)
          Object.entries(subjectCounts).forEach(([subId, count]) => {
              if (count > 2) { // Hardcoded limit of 2 per day for MVP simplicity
                   const subName = state.subjects.find(s => s.id === subId)?.name;
                   conflicts.push({
                      id: `daily-${cls.id}-${day}-${subId}`,
                      type: 'CONSTRAINT_VIOLATION',
                      description: `${cls.name} has ${count} periods of ${subName} on ${day} (Recommended max: 2).`,
                      severity: 'low',
                      involvedIds: [cls.id]
                   });
              }
          });
      });
  });

  return conflicts;
};

// --- Generator Logic (Backtracking) ---

interface LessonTask {
    id: string; // Unique ID for the task
    classId: string;
    subjectId: string;
    validTeachers: string[];
}

export const generateTimetable = (state: AppState, preserveLocked: boolean): TimetableGrid => {
  // 1. Initialize Grid
  const newTimetable: TimetableGrid = JSON.parse(JSON.stringify(state.timetable));
  
  // Ensure structure exists
  state.classes.forEach(c => {
      if (!newTimetable[c.id]) newTimetable[c.id] = {} as any;
      DAYS.forEach(d => {
          if (!newTimetable[c.id][d]) newTimetable[c.id][d] = {};
      });
  });

  // Clear non-locked if requested
  if (!preserveLocked) {
      state.classes.forEach(cls => {
          DAYS.forEach(d => {
              state.config.periods.forEach(p => {
                  if (!newTimetable[cls.id][d][p.id]?.locked) {
                      delete newTimetable[cls.id][d][p.id];
                  }
              });
          });
      });
  }

  // 2. Build Task List
  const lessonsToSchedule: LessonTask[] = [];

  state.classes.forEach(cls => {
      state.subjects.forEach(sub => {
          // Count placed
          let placedCount = 0;
          DAYS.forEach(d => {
              state.config.periods.forEach(p => {
                  const entry = newTimetable[cls.id]?.[d]?.[p.id];
                  if (entry?.subjectId === sub.id) placedCount++;
              });
          });

          const needed = sub.periodsPerWeek - placedCount;
          if (needed > 0) {
              const validTeachers = state.teachers
                .filter(t => t.subjects.includes(sub.id))
                .map(t => t.id);
              
              for (let i = 0; i < needed; i++) {
                  lessonsToSchedule.push({
                      id: `${cls.id}-${sub.id}-${i}`,
                      classId: cls.id,
                      subjectId: sub.id,
                      validTeachers
                  });
              }
          }
      });
  });

  // 3. Sort Tasks (Heuristic: Most constrained first)
  // Sort by: fewer valid teachers first
  lessonsToSchedule.sort((a, b) => a.validTeachers.length - b.validTeachers.length);

  // 4. Backtracking Solver
  const solveTimetable = (taskIndex: number): boolean => {
      if (taskIndex >= lessonsToSchedule.length) {
          return true; // All done
      }

      const task = lessonsToSchedule[taskIndex];
      const cls = state.classes.find(c => c.id === task.classId);
      if (!cls) return false;

      // Try every period in order (Deterministic)
      for (const day of DAYS) {
          // Check daily limit heuristic (don't place if already 2 this day)
          if (getDailySubjectCount(newTimetable, task.classId, day, task.subjectId) >= 2) {
              continue; // Skip this day for this subject
          }

          for (const period of state.config.periods) {
              if (period.isBreak) continue;

              // Check if slot is empty
              if (newTimetable[task.classId][day][period.id]?.subjectId) continue;

              // Try each teacher
              // If no teachers defined for subject, we can't place it (or place without teacher?)
              // For MVP, if no teacher, we skip placement or place with null teacher.
              const teachersToTry = task.validTeachers.length > 0 ? task.validTeachers : [null];

              for (const tId of teachersToTry) {
                  // Check Teacher Availability
                  if (tId) {
                      // Busy elsewhere?
                      if (isTeacherBusy(newTimetable, tId, day, period.id)) continue;
                      
                      // Unavailable constraints?
                      const teacher = state.teachers.find(t => t.id === tId);
                      if (teacher?.unavailablePeriods.some(u => u.day === day && u.periodId === period.id)) continue;
                      
                      // Check teacher max load (simple daily check)
                      // This is expensive to check every step, maybe skip for prototype or basic check
                  }

                  // Place
                  newTimetable[task.classId][day][period.id] = {
                      subjectId: task.subjectId,
                      teacherId: tId,
                      locked: false
                  };

                  // Recurse
                  if (solveTimetable(taskIndex + 1)) {
                      return true;
                  }

                  // Backtrack
                  delete newTimetable[task.classId][day][period.id];
              }
          }
      }

      return false; // Could not place this task anywhere
  };

  // Run solver
  // We allow partial solutions if full fail? 
  // For MVP, we try to solve. If false, we might return partial grid (the state of recursion where it failed?)
  // Actually, standard backtracking returns clean fail. 
  // Let's copy the grid before solving. If fail, maybe return "Best Effort"?
  // To keep it simple: If solve returns false, we return what we managed to fill (greedy-ish result) or the clean slate.
  // Ideally, we want to fill as much as possible.
  // A simple way to support "Best Effort" in backtracking is to not return false immediately but try to skip the task.
  // But that makes it exponential.
  
  // Let's stick to: Try to solve.
  const success = solveTimetable(0);
  
  if (!success) {
      console.warn("Could not find a perfect timetable. Returning partial result.");
      // In a real app, we would handle this gracefully. 
      // The `newTimetable` will contain the state where it got stuck, 
      // but because of backtracking, it might be empty if it failed at root.
      // Modifying solve to be "Best Effort" is complex. 
      // For this prototype, we return whatever is in `newTimetable` (likely incomplete if it backtracked to start).
      // A better fallback for MVP: If backtracking fails, run a simple Greedy pass for remaining items.
  }

  return newTimetable;
};
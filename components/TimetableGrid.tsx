import React, { useState } from 'react';
import { AppState, DAYS, Period, ScheduleEntry, DayOfWeek } from '../types';

interface Props {
  state: AppState;
  viewMode: 'class' | 'teacher';
  selectedId: string; // classId or teacherId
  onCellUpdate: (classId: string, day: DayOfWeek, periodId: number, changes: Partial<ScheduleEntry>) => void;
  onClearCell: (classId: string, day: DayOfWeek, periodId: number) => void;
}

const TimetableGrid: React.FC<Props> = ({ state, viewMode, selectedId, onCellUpdate, onClearCell }) => {
  const [dragSource, setDragSource] = useState<{day: DayOfWeek, periodId: number, classId: string} | null>(null);

  // Helper to find entry based on view mode
  // Returns entry + the classId it belongs to (crucial for Teacher View)
  const getEntryAndClass = (day: DayOfWeek, periodId: number): { entry: ScheduleEntry | undefined, classId: string | null } => {
    if (viewMode === 'class') {
        return { 
            entry: state.timetable[selectedId]?.[day]?.[periodId], 
            classId: selectedId 
        };
    } else {
        // Teacher View: Search all classes to find where this teacher is assigned
        // This is O(Classes), but fine for MVP
        for (const c of state.classes) {
            const entry = state.timetable[c.id]?.[day]?.[periodId];
            if (entry && entry.teacherId === selectedId) {
                return { entry, classId: c.id };
            }
        }
        return { entry: undefined, classId: null };
    }
  };

  const getCellLabel = (entry: ScheduleEntry, classId: string | null) => {
    const sub = state.subjects.find(s => s.id === entry.subjectId)?.name || '-';
    if (viewMode === 'class') {
        const teacher = state.teachers.find(t => t.id === entry.teacherId)?.name || '';
        return { main: sub, sub: teacher };
    } else {
        const cls = state.classes.find(c => c.id === classId)?.name || '';
        return { main: cls, sub: sub };
    }
  };

  const handleDragStart = (e: React.DragEvent, day: DayOfWeek, periodId: number) => {
    const { entry, classId } = getEntryAndClass(day, periodId);
    if (!entry || !entry.subjectId || !classId) {
        e.preventDefault();
        return;
    }
    setDragSource({ day, periodId, classId });
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDrop = (e: React.DragEvent, targetDay: DayOfWeek, targetPeriodId: number) => {
    e.preventDefault();
    if (!dragSource) return;

    // In Teacher view, we can only move if we know which class we are moving.
    // If we drop onto an empty slot in Teacher View, we are moving the class's lesson to that slot.
    // BUT, we must check if that Class is free at that slot!
    // For MVP simplicity, let's allow the move and rely on the conflict system to flag issues.

    const { entry: sourceEntry, classId: sourceClassId } = getEntryAndClass(dragSource.day, dragSource.periodId);
    
    // Safety check
    if (!sourceEntry || sourceClassId !== dragSource.classId) return;

    const { entry: targetEntry, classId: targetClassId } = getEntryAndClass(targetDay, targetPeriodId);

    // Swap Logic
    // If target is empty, we just move source to target for sourceClassId
    // If target is occupied, we can only swap if it's the SAME class (in Class View) 
    // OR if we are in Class View.
    // In Teacher View, swapping between two DIFFERENT classes is complex (Class A's Math vs Class B's English).
    // Let's restrict Swap in Teacher View to "Only if target is empty" to avoid confusion, or standard swap if valid.
    
    // Case 1: Target is empty. Move Source Class's lesson to Target.
    if (!targetEntry || !targetEntry.subjectId) {
         onCellUpdate(sourceClassId, targetDay, targetPeriodId, {
            subjectId: sourceEntry.subjectId,
            teacherId: sourceEntry.teacherId,
            locked: true
        });
        onClearCell(sourceClassId, dragSource.day, dragSource.periodId);
    } 
    // Case 2: Target is occupied. 
    else {
        // Only allow swap if we are in Class View (same class)
        if (viewMode === 'class') {
             onCellUpdate(sourceClassId, targetDay, targetPeriodId, {
                subjectId: sourceEntry.subjectId,
                teacherId: sourceEntry.teacherId,
                locked: true
            });
            onCellUpdate(sourceClassId, dragSource.day, dragSource.periodId, {
                subjectId: targetEntry.subjectId,
                teacherId: targetEntry.teacherId,
                locked: true
            });
        } else {
            // Teacher view swap across classes is too risky for MVP UX (confusing).
            // Example: Swapping JSS1 Math (Mon) with JSS2 English (Tue) for same teacher? 
            // Technically valid, but let's allow it.
            if (targetClassId) {
                onCellUpdate(sourceClassId, targetDay, targetPeriodId, {
                    subjectId: sourceEntry.subjectId,
                    teacherId: sourceEntry.teacherId,
                    locked: true
                });
                onCellUpdate(targetClassId, dragSource.day, dragSource.periodId, {
                    subjectId: targetEntry.subjectId,
                    teacherId: targetEntry.teacherId,
                    locked: true
                });
            }
        }
    }
    
    setDragSource(null);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  };

  const getConflictForCell = (day: DayOfWeek, periodId: number) => {
      // Use helper to get the relevant teacher/class for this cell
      const { entry, classId } = getEntryAndClass(day, periodId);
      if(!entry) return null;

      // In Class View, show conflicts for this class OR the teacher assigned
      // In Teacher View, show conflicts for this teacher
      
      const teacherId = entry.teacherId;
      
      return state.conflicts.find(c => {
          const isTimeMatch = c.id.includes(day) && c.id.includes(periodId.toString());
          if (!isTimeMatch) return false;
          
          const involved = c.involvedIds;
          if (viewMode === 'class') {
               return involved.includes(selectedId) || (teacherId && involved.includes(teacherId));
          } else {
               return involved.includes(selectedId);
          }
      });
  };

  return (
    <div className="overflow-x-auto bg-white rounded shadow-sm border border-slate-200">
      <table className="w-full text-sm text-left">
        <thead className="bg-slate-100 text-slate-600 font-semibold border-b">
          <tr>
            <th className="p-3 border-r w-32 sticky left-0 bg-slate-100">Day</th>
            {state.config.periods.map(p => (
              <th key={p.id} className="p-3 border-r min-w-[120px] text-center">
                <div>{p.label}</div>
                <div className="text-xs font-normal text-slate-400">{p.startTime} - {p.endTime}</div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {DAYS.map(day => (
            <tr key={day} className="border-b last:border-0 hover:bg-slate-50 transition-colors">
              <td className="p-3 font-medium text-slate-700 border-r sticky left-0 bg-white">{day}</td>
              {state.config.periods.map(period => {
                if (period.isBreak) {
                    return <td key={period.id} className="bg-slate-100 border-r text-center text-slate-400 text-xs rotate-90 sm:rotate-0">BREAK</td>
                }
                
                const { entry, classId } = getEntryAndClass(day, period.id);
                const conflict = getConflictForCell(day, period.id);
                const labels = entry ? getCellLabel(entry, classId) : null;
                
                return (
                  <td 
                    key={period.id} 
                    className={`border-r p-1 relative h-24 align-top transition-colors
                        ${conflict ? 'bg-red-50 border-2 border-red-500' : ''}
                        ${entry?.locked ? 'bg-indigo-50/30' : ''}
                    `}
                    draggable={!!entry?.subjectId}
                    onDragStart={(e) => handleDragStart(e, day, period.id)}
                    onDrop={(e) => handleDrop(e, day, period.id)}
                    onDragOver={handleDragOver}
                  >
                    {entry?.subjectId && labels ? (
                        <div className={`h-full w-full rounded p-2 flex flex-col justify-between border
                            ${conflict ? 'border-red-400 bg-white' : 'border-indigo-100 bg-white hover:border-indigo-300'}
                            cursor-grab active:cursor-grabbing
                        `}>
                            <div>
                                <div className="font-bold text-slate-800 leading-tight">
                                    {labels.main}
                                </div>
                                <div className="text-xs text-slate-500 mt-1">
                                    {labels.sub}
                                </div>
                            </div>
                            <div className="flex justify-between items-end">
                                {entry.locked && (
                                    <span title="Locked" className="text-xs text-indigo-400">🔒</span>
                                )}
                                {conflict && (
                                    <span title={conflict.description} className="text-red-500 text-xs font-bold">⚠️</span>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div className="h-full w-full flex items-center justify-center text-slate-300 text-xs group">
                           <span className="group-hover:text-slate-400">+</span> 
                        </div>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default TimetableGrid;
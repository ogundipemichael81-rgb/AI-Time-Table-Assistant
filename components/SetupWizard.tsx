import React, { useState } from 'react';
import { AppState, ClassGroup, Subject, Teacher, SchoolConfig } from '../types';
import TimeFrameEditor from './TimeFrameEditor';

interface Props {
  state: AppState;
  onUpdate: (data: Partial<AppState>, removedPeriodIds?: number[]) => void;
}

const SetupWizard: React.FC<Props> = ({ state, onUpdate }) => {
  const [activeTab, setActiveTab] = useState<'classes' | 'subjects' | 'teachers' | 'periods'>('classes');

  // Input States
  const [newClass, setNewClass] = useState("");
  const [newSubject, setNewSubject] = useState("");
  const [newTeacherName, setNewTeacherName] = useState("");

  const addClass = () => {
    if (!newClass) return;
    const cls: ClassGroup = { id: `c_${Date.now()}`, name: newClass, level: 'Secondary' };
    onUpdate({ classes: [...state.classes, cls] });
    setNewClass("");
  };

  const addSubject = () => {
    if (!newSubject) return;
    const sub: Subject = { id: `s_${Date.now()}`, name: newSubject, periodsPerWeek: 3 };
    onUpdate({ subjects: [...state.subjects, sub] });
    setNewSubject("");
  };

  const addTeacher = () => {
    if (!newTeacherName) return;
    const t: Teacher = { 
        id: `t_${Date.now()}`, 
        name: newTeacherName, 
        subjects: [], 
        maxPeriodsPerDay: 5, 
        unavailablePeriods: [] 
    };
    onUpdate({ teachers: [...state.teachers, t] });
    setNewTeacherName("");
  };

  const assignSubjectToTeacher = (tId: string, sId: string) => {
      const updatedTeachers = state.teachers.map(t => {
          if (t.id !== tId) return t;
          if (t.subjects.includes(sId)) return t;
          return { ...t, subjects: [...t.subjects, sId] };
      });
      onUpdate({ teachers: updatedTeachers });
  };

  const handleConfigUpdate = (newConfig: SchoolConfig, removedPeriodIds: number[]) => {
      onUpdate({ config: newConfig }, removedPeriodIds);
  };

  const handleCSVUpload = (e: React.ChangeEvent<HTMLInputElement>, type: 'classes' | 'subjects' | 'teachers') => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
        const text = event.target?.result as string;
        const lines = text.split('\n').slice(1); // Skip header

        if (type === 'classes') {
            const newClasses: ClassGroup[] = [];
            lines.forEach((line, idx) => {
                const [name, level] = line.split(',').map(s => s.trim());
                if (name) {
                    newClasses.push({ 
                        id: `c_csv_${Date.now()}_${idx}`, 
                        name, 
                        level: (level === 'Primary' || level === 'Secondary') ? level : 'Secondary' 
                    });
                }
            });
            onUpdate({ classes: [...state.classes, ...newClasses] });
        } else if (type === 'subjects') {
            const newSubjects: Subject[] = [];
            lines.forEach((line, idx) => {
                const [name, periods] = line.split(',').map(s => s.trim());
                if (name) {
                    newSubjects.push({
                        id: `s_csv_${Date.now()}_${idx}`,
                        name,
                        periodsPerWeek: parseInt(periods) || 3
                    });
                }
            });
            onUpdate({ subjects: [...state.subjects, ...newSubjects] });
        } else if (type === 'teachers') {
             const newTeachers: Teacher[] = [];
             lines.forEach((line, idx) => {
                 // CSV Format: Name, Subject1|Subject2
                 const [name, subjectsStr] = line.split(',').map(s => s.trim());
                 if (name) {
                     const subjectNames = subjectsStr ? subjectsStr.split('|').map(s => s.trim()) : [];
                     const subjectIds = subjectNames.map(sName => {
                         const existing = state.subjects.find(s => s.name.toLowerCase() === sName.toLowerCase());
                         return existing ? existing.id : null;
                     }).filter(id => id !== null) as string[];

                     newTeachers.push({
                         id: `t_csv_${Date.now()}_${idx}`,
                         name,
                         subjects: subjectIds,
                         maxPeriodsPerDay: 5,
                         unavailablePeriods: []
                     });
                 }
             });
             onUpdate({ teachers: [...state.teachers, ...newTeachers] });
        }
        e.target.value = ''; // Reset input
    };
    reader.readAsText(file);
  };

  return (
    <div className="p-6">
      <h2 className="text-2xl font-bold text-slate-800 mb-6">School Configuration</h2>
      
      <div className="flex gap-2 border-b mb-6 overflow-x-auto">
        {['periods', 'classes', 'subjects', 'teachers'].map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab as any)}
            className={`pb-2 px-4 capitalize whitespace-nowrap ${activeTab === tab ? 'border-b-2 border-indigo-600 text-indigo-600 font-medium' : 'text-slate-500 hover:text-slate-700'}`}
          >
            {tab === 'periods' ? 'Time Frame / Periods' : tab}
          </button>
        ))}
      </div>

      <div className="space-y-6">
        {activeTab === 'periods' && (
            <TimeFrameEditor config={state.config} onUpdate={handleConfigUpdate} />
        )}

        {/* CSV Import Section for resources */}
        {activeTab !== 'periods' && (
        <div className="bg-slate-50 border border-slate-200 rounded p-4 mb-4">
            <h3 className="text-sm font-semibold text-slate-700 mb-2">Bulk Import {activeTab} (CSV)</h3>
            <div className="flex items-center gap-4">
                <input 
                    type="file" 
                    accept=".csv"
                    onChange={(e) => handleCSVUpload(e, activeTab as any)}
                    className="block w-full text-sm text-slate-500
                    file:mr-4 file:py-2 file:px-4
                    file:rounded-full file:border-0
                    file:text-sm file:font-semibold
                    file:bg-indigo-50 file:text-indigo-700
                    hover:file:bg-indigo-100"
                />
                <div className="text-xs text-slate-400 italic hidden sm:block">
                    {activeTab === 'classes' && "Format: Name, Level"}
                    {activeTab === 'subjects' && "Format: Name, PeriodsPerWeek"}
                    {activeTab === 'teachers' && "Format: Name, Subject1|Subject2"}
                </div>
            </div>
        </div>
        )}

        {activeTab === 'classes' && (
          <div>
            <div className="flex gap-2 mb-4">
              <input 
                value={newClass}
                onChange={(e) => setNewClass(e.target.value)}
                placeholder="Class Name (e.g. JSS1 A)" 
                className="border p-2 rounded w-full max-w-md"
              />
              <button onClick={addClass} className="bg-indigo-600 text-white px-4 py-2 rounded">Add Class</button>
            </div>
            <ul className="grid grid-cols-2 md:grid-cols-3 gap-2">
              {state.classes.map(c => (
                <li key={c.id} className="p-3 bg-slate-50 border rounded flex justify-between items-center">
                    <span>{c.name}</span>
                    <button onClick={() => onUpdate({ classes: state.classes.filter(x => x.id !== c.id) })} className="text-red-500 text-xs">Remove</button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {activeTab === 'subjects' && (
          <div>
             <div className="flex gap-2 mb-4">
              <input 
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value)}
                placeholder="Subject (e.g. Mathematics)" 
                className="border p-2 rounded w-full max-w-md"
              />
              <button onClick={addSubject} className="bg-indigo-600 text-white px-4 py-2 rounded">Add Subject</button>
            </div>
            <ul className="grid grid-cols-2 md:grid-cols-3 gap-2">
              {state.subjects.map(s => (
                <li key={s.id} className="p-3 bg-slate-50 border rounded flex justify-between items-center">
                    <span>{s.name}</span>
                    <button onClick={() => onUpdate({ subjects: state.subjects.filter(x => x.id !== s.id) })} className="text-red-500 text-xs">Remove</button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {activeTab === 'teachers' && (
          <div>
             <div className="flex gap-2 mb-4">
              <input 
                value={newTeacherName}
                onChange={(e) => setNewTeacherName(e.target.value)}
                placeholder="Teacher Name (e.g. Mr. Okafor)" 
                className="border p-2 rounded w-full max-w-md"
              />
              <button onClick={addTeacher} className="bg-indigo-600 text-white px-4 py-2 rounded">Add Teacher</button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {state.teachers.map(t => (
                <div key={t.id} className="p-4 bg-slate-50 border rounded">
                    <div className="flex justify-between font-medium mb-2">
                        {t.name}
                        <button onClick={() => onUpdate({ teachers: state.teachers.filter(x => x.id !== t.id) })} className="text-red-500 text-xs">Remove</button>
                    </div>
                    <div className="text-xs text-slate-500 mb-2">Can teach:</div>
                    <div className="flex flex-wrap gap-1 mb-2">
                        {t.subjects.map(sid => {
                            const sub = state.subjects.find(s => s.id === sid);
                            return <span key={sid} className="px-2 py-0.5 bg-blue-100 text-blue-700 rounded-full text-xs">{sub?.name}</span>
                        })}
                    </div>
                    <select 
                        className="text-xs border rounded p-1 w-full"
                        onChange={(e) => assignSubjectToTeacher(t.id, e.target.value)}
                        value=""
                    >
                        <option value="" disabled>+ Assign Subject</option>
                        {state.subjects.filter(s => !t.subjects.includes(s.id)).map(s => (
                            <option key={s.id} value={s.id}>{s.name}</option>
                        ))}
                    </select>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default SetupWizard;
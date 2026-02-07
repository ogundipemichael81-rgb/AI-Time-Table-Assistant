import React, { useState, useEffect } from 'react';
import { Period, SchoolConfig } from '../types';

interface Props {
  config: SchoolConfig;
  onUpdate: (newConfig: SchoolConfig, removedPeriodIds: number[]) => void;
}

const TimeFrameEditor: React.FC<Props> = ({ config, onUpdate }) => {
  const [periods, setPeriods] = useState<Period[]>([]);

  useEffect(() => {
    setPeriods(config.periods);
  }, [config.periods]);

  const handlePeriodChange = (id: number, field: keyof Period, value: any) => {
    setPeriods(prev => prev.map(p => p.id === id ? { ...p, [field]: value } : p));
  };

  const addPeriod = () => {
    const newId = Math.max(0, ...periods.map(p => p.id)) + 1;
    setPeriods(prev => [...prev, {
        id: newId,
        label: `Period ${prev.length + 1}`,
        isBreak: false,
        startTime: '00:00',
        endTime: '00:00'
    }]);
  };

  const removePeriod = (id: number) => {
    setPeriods(prev => prev.filter(p => p.id !== id));
  };

  const handleSave = () => {
    // Determine removed IDs to handle unplaced lessons
    const originalIds = config.periods.map(p => p.id);
    const newIds = periods.map(p => p.id);
    const removedIds = originalIds.filter(id => !newIds.includes(id));

    onUpdate({ ...config, periods }, removedIds);
  };

  return (
    <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-6">
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-xl font-bold text-slate-800">Time Frame & Periods</h2>
        <button 
            onClick={handleSave}
            className="bg-indigo-600 text-white px-4 py-2 rounded shadow hover:bg-indigo-700 transition-colors"
        >
            Apply Time Changes
        </button>
      </div>

      <div className="space-y-3">
          <div className="grid grid-cols-12 gap-2 text-xs font-semibold text-slate-500 uppercase pb-2 border-b">
              <div className="col-span-1"># ID</div>
              <div className="col-span-3">Label</div>
              <div className="col-span-2">Start Time</div>
              <div className="col-span-2">End Time</div>
              <div className="col-span-2 text-center">Is Break?</div>
              <div className="col-span-2">Actions</div>
          </div>
          
          {periods.map((p, idx) => (
              <div key={p.id} className="grid grid-cols-12 gap-2 items-center text-sm p-2 hover:bg-slate-50 rounded transition-colors border border-transparent hover:border-slate-100">
                  <div className="col-span-1 font-mono text-slate-400">{p.id}</div>
                  <div className="col-span-3">
                      <input 
                        value={p.label} 
                        onChange={e => handlePeriodChange(p.id, 'label', e.target.value)}
                        className="w-full border rounded px-2 py-1"
                      />
                  </div>
                  <div className="col-span-2">
                      <input 
                        type="time"
                        value={p.startTime} 
                        onChange={e => handlePeriodChange(p.id, 'startTime', e.target.value)}
                        className="w-full border rounded px-2 py-1"
                      />
                  </div>
                  <div className="col-span-2">
                       <input 
                        type="time"
                        value={p.endTime} 
                        onChange={e => handlePeriodChange(p.id, 'endTime', e.target.value)}
                        className="w-full border rounded px-2 py-1"
                      />
                  </div>
                  <div className="col-span-2 flex justify-center">
                      <input 
                        type="checkbox"
                        checked={p.isBreak}
                        onChange={e => handlePeriodChange(p.id, 'isBreak', e.target.checked)}
                        className="h-4 w-4 text-indigo-600 rounded"
                      />
                  </div>
                  <div className="col-span-2">
                      <button 
                        onClick={() => removePeriod(p.id)}
                        className="text-red-500 hover:text-red-700 text-xs font-medium px-2 py-1 rounded hover:bg-red-50"
                      >
                          Remove
                      </button>
                  </div>
              </div>
          ))}
      </div>

      <button 
        onClick={addPeriod}
        className="mt-4 w-full py-2 border-2 border-dashed border-slate-300 text-slate-500 rounded hover:border-indigo-400 hover:text-indigo-600 transition-colors font-medium flex items-center justify-center gap-2"
      >
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M10 5a1 1 0 011 1v3h3a1 1 0 110 2h-3v3a1 1 0 11-2 0v-3H6a1 1 0 110-2h3V6a1 1 0 011-1z" clipRule="evenodd" /></svg>
          Add Period
      </button>
    </div>
  );
};

export default TimeFrameEditor;
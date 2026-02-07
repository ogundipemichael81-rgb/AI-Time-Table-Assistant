import React, { useState, useRef, useEffect } from 'react';
import { getAIProposal } from '../services/geminiService';
import { AIChangeProposal, AppState } from '../types';

interface Props {
  state: AppState;
  onApplyChanges: (proposal: AIChangeProposal) => void;
}

const AIAssistant: React.FC<Props> = ({ state, onApplyChanges }) => {
  const [messages, setMessages] = useState<Array<{ role: 'user' | 'ai'; text: string; proposal?: AIChangeProposal }>>([
      { role: 'ai', text: 'Hello! I am your Timetable Assistant. I can help you move classes, fix conflicts, or balance teacher workloads. What would you like to do?' }
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSend = async () => {
    if (!input.trim() || isLoading) return;
    
    const userMsg = input;
    setInput('');
    setMessages(prev => [...prev, { role: 'user', text: userMsg }]);
    setIsLoading(true);

    try {
        const history = messages.map(m => m.text);
        const result = await getAIProposal(history, state, userMsg);
        
        setMessages(prev => [...prev, { 
            role: 'ai', 
            text: result.summary,
            proposal: result
        }]);

    } catch (error) {
        setMessages(prev => [...prev, { role: 'ai', text: "Sorry, I encountered an error connecting to the AI service. Please check your API key." }]);
    } finally {
        setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
      if (e.key === 'Enter') handleSend();
  };

  const getChangesCount = (p: AIChangeProposal) => {
      let count = p.changes.length;
      if (p.configUpdate && Object.keys(p.configUpdate).length > 0) count++;
      if (p.resourceUpdates) {
          count += (p.resourceUpdates.upsertClasses?.length || 0);
          count += (p.resourceUpdates.upsertSubjects?.length || 0);
          count += (p.resourceUpdates.upsertTeachers?.length || 0);
          count += (p.resourceUpdates.removeResourceIds?.length || 0);
      }
      return count;
  };

  return (
    <div className="flex flex-col h-full bg-white border-l border-slate-200">
      <div className="p-4 bg-indigo-600 text-white font-medium flex items-center gap-2">
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
            <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-11a1 1 0 10-2 0 1 1 0 002 0zm1.59 8l-1.59-8h-2l-1.59 8h5.18z" clipRule="evenodd" />
        </svg>
        AI Assistant
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50 scrollbar-hide" ref={scrollRef}>
        {messages.map((m, idx) => (
            <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[85%] rounded-lg p-3 text-sm shadow-sm ${
                    m.role === 'user' ? 'bg-indigo-600 text-white' : 'bg-white text-slate-800 border'
                }`}>
                    <p>{m.text}</p>
                    {m.proposal && getChangesCount(m.proposal) > 0 && (
                        <div className="mt-3 pt-3 border-t border-slate-100">
                            <div className="text-xs text-slate-500 mb-2 font-mono bg-slate-100 p-2 rounded">
                                <strong>Reasoning:</strong> {m.proposal.reasoning}
                            </div>
                            {m.proposal.conflictAnalysis && (
                                <div className="text-xs text-orange-700 mb-2 font-mono bg-orange-50 border border-orange-100 p-2 rounded flex gap-1 items-start">
                                    <span className="shrink-0">⚠️</span>
                                    <span>{m.proposal.conflictAnalysis}</span>
                                </div>
                            )}
                            <button 
                                onClick={() => onApplyChanges(m.proposal!)}
                                className="w-full bg-indigo-100 hover:bg-indigo-200 text-indigo-700 py-2 px-3 rounded text-xs font-semibold transition-colors flex items-center justify-center gap-2"
                            >
                                <span>✨ Apply {getChangesCount(m.proposal!)} Changes</span>
                            </button>
                        </div>
                    )}
                </div>
            </div>
        ))}
        {isLoading && (
            <div className="flex justify-start">
                <div className="bg-white border text-slate-500 rounded-lg p-3 text-xs shadow-sm flex items-center gap-2">
                    <div className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce"></div>
                    <div className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce delay-75"></div>
                    <div className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce delay-150"></div>
                    Thinking...
                </div>
            </div>
        )}
      </div>

      <div className="p-4 bg-white border-t">
        <div className="relative">
            <input 
                type="text" 
                className="w-full border border-slate-300 rounded-full py-2 pl-4 pr-12 focus:outline-none focus:border-indigo-500 text-sm"
                placeholder="Ask to move classes or edit setup..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
            />
            <button 
                onClick={handleSend}
                disabled={isLoading}
                className="absolute right-1 top-1 bg-indigo-600 text-white p-1.5 rounded-full hover:bg-indigo-700 disabled:opacity-50"
            >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                </svg>
            </button>
        </div>
      </div>
    </div>
  );
};

export default AIAssistant;
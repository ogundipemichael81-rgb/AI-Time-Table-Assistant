export type DayOfWeek = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday';
export const DAYS: DayOfWeek[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

export interface Period {
  id: number;
  label: string;
  isBreak: boolean;
  startTime: string;
  endTime: string;
}

export interface Teacher {
  id: string;
  name: string;
  subjects: string[]; // Subject IDs
  maxPeriodsPerDay: number;
  unavailablePeriods: Array<{ day: DayOfWeek; periodId: number }>;
}

export interface Subject {
  id: string;
  name: string;
  periodsPerWeek: number;
  isDoublePeriod?: boolean; // e.g., Maths
}

export interface ClassGroup {
  id: string;
  name: string; // e.g., JSS1, Primary 4
  level: 'Primary' | 'Secondary';
}

// The core cell data
export interface ScheduleEntry {
  subjectId: string | null;
  teacherId: string | null;
  locked: boolean;
}

// Structure: ClassID -> Day -> PeriodIndex -> Entry
export type TimetableGrid = Record<string, Record<DayOfWeek, Record<number, ScheduleEntry>>>;

export interface Conflict {
  id: string;
  type: 'TEACHER_OVERLAP' | 'CLASS_OVERLAP' | 'CONSTRAINT_VIOLATION' | 'UNAVAILABLE' | 'UNPLACED';
  description: string;
  severity: 'high' | 'medium' | 'low';
  involvedIds: string[]; // TeacherIDs or ClassIDs
}

export interface Constraints {
  maxConsecutivePeriods: number;
  maxPeriodsPerDay: number;
  // Add more customizable constraints here
}

export interface SchoolConfig {
  name: string;
  type: 'Primary' | 'Secondary' | 'Both';
  periods: Period[];
}

export interface AuditLogEntry {
  id: string;
  timestamp: string; // Serialized date
  action: 'MANUAL_EDIT' | 'AUTO_GENERATE' | 'AI_APPLY' | 'CLEAR' | 'IMPORT' | 'CONFIG_CHANGE' | 'UNDO';
  details: string;
}

export interface UnplacedLesson {
  id: string;
  classId: string;
  subjectId: string;
  teacherId: string | null;
  originalDay?: DayOfWeek;
  originalPeriodId?: number;
  reason: string;
}

export interface AppState {
  config: SchoolConfig;
  classes: ClassGroup[];
  subjects: Subject[];
  teachers: Teacher[];
  timetable: TimetableGrid;
  conflicts: Conflict[];
  constraints: Constraints;
  auditLogs: AuditLogEntry[];
  unplacedLessons: UnplacedLesson[];
}

export interface AIChangeProposal {
  summary: string;
  reasoning: string;
  conflictAnalysis: string; // Assessment of potential side effects
  
  // Timetable edits
  changes: Array<{
    classId: string;
    day: DayOfWeek;
    periodId: number;
    subjectId: string | null;
    teacherId: string | null;
    locked?: boolean;
  }>;

  // New: Config/Resource edits
  configUpdate?: Partial<SchoolConfig>;
  resourceUpdates?: {
      classes?: ClassGroup[]; // If provided, replaces/updates logic (simplified for now: replace list or merge?)
      // For this patch format, let's assume specific add/update/remove arrays would be better, 
      // but to fit the prompt "return structured patches for...", let's simply allow full list replacement or partial updates.
      // We will use "upsert" logic. If ID exists, update. If not, add.
      upsertClasses?: ClassGroup[];
      upsertSubjects?: Subject[];
      upsertTeachers?: Teacher[];
      removeResourceIds?: { type: 'class'|'subject'|'teacher', id: string }[];
  };
}
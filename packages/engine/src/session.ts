import type { ScheduledTask } from './pack.js';

export interface StudySession {
  taskIds: string[];
  day: number;
  minutes: number;
}

/** Derive groups from atomic tasks. A whole consecutive core run forms one session. */
export function deriveSessions(tasks: readonly ScheduledTask[]): StudySession[] {
  const sessions: StudySession[] = [];
  let run: ScheduledTask[] = [];
  const flush = (): void => {
    const minutes = run.reduce((sum, task) => sum + task.minutes, 0);
    if (run.length >= 3 && minutes >= 45)
      sessions.push({ taskIds: run.map((t) => t.id), day: run[0]?.day ?? 1, minutes });
    run = [];
  };
  for (const task of tasks) {
    if (task.kind !== 'core' || (run.length > 0 && run[0]?.day !== task.day)) flush();
    if (task.kind === 'core') run.push(task);
  }
  flush();
  return sessions;
}

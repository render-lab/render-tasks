/** Overrides accepted per run; anything omitted falls back to env, then defaults. */
export interface MeetingInput {
  /** Gmail search query selecting the threads to brief on (Gmail search syntax). */
  query?: string;
  /** Max threads/messages to pull for the brief. */
  maxThreads?: number;
  /** Title of the calendar event that gets created. */
  summary?: string;
  /** Event start (ISO-8601). If start+end are both omitted, a slot is suggested. */
  start?: string;
  /** Event end (ISO-8601). If start+end are both omitted, a slot is suggested. */
  end?: string;
  /** Length of the meeting to book when suggesting a slot. */
  durationMinutes?: number;
  /** Calendar the event is created on (defaults to GCAL_CALENDAR_ID, then "primary"). */
  calendarId?: string;
  /** Attendee emails to invite. */
  attendees?: string[];
  /** Soft target length for the brief, in words. */
  maxWords?: number;
  /** Name of the Drive file the brief is uploaded as. */
  briefName?: string;
  /** Provider-prefixed model id override, e.g. "anthropic/claude-opus-4-8". */
  model?: string;
}

export interface MeetingConfig {
  query: string;
  maxThreads: number;
  summary: string;
  start?: string;
  end?: string;
  durationMinutes: number;
  calendarId: string;
  attendees: string[];
  maxWords: number;
  briefName: string;
  model?: string;
}

/**
 * Resolve run config from per-run overrides, then environment, then defaults.
 * `query` is required — pass it per run, or set MEETING_QUERY.
 */
export function loadConfig(
  input: MeetingInput = {},
  env: NodeJS.ProcessEnv = process.env,
): MeetingConfig {
  const query = input.query ?? env.MEETING_QUERY;
  if (!query) {
    throw new Error(
      "No Gmail query configured. Set MEETING_QUERY or pass { query } to meetingPrep.run.",
    );
  }
  return {
    query,
    maxThreads: input.maxThreads ?? numberFromEnv(env.MEETING_MAX_THREADS, 10),
    summary: input.summary ?? env.MEETING_SUMMARY ?? "Meeting prep",
    start: input.start ?? env.MEETING_START,
    end: input.end ?? env.MEETING_END,
    durationMinutes:
      input.durationMinutes ?? numberFromEnv(env.MEETING_DURATION_MINUTES, 30),
    calendarId: input.calendarId ?? env.GCAL_CALENDAR_ID ?? "primary",
    attendees: input.attendees ?? listFromEnv(env.MEETING_ATTENDEES),
    maxWords: input.maxWords ?? numberFromEnv(env.MEETING_MAX_WORDS, 150),
    briefName: input.briefName ?? env.MEETING_BRIEF_NAME ?? "meeting-prep-brief.txt",
    model: input.model ?? env.LLM_MODEL,
  };
}

function numberFromEnv(value: string | undefined, fallback: number): number {
  const n = value === undefined ? NaN : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function listFromEnv(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

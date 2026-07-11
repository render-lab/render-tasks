// JSON-serializable DTOs for the gcal.* tasks. Never return raw Google Calendar
// API responses across a task boundary — map them in the port.

/** A calendar event, flattened to the fields a workflow needs. Times are ISO 8601. */
export interface CalEvent {
  id: string;
  summary: string;
  start: string;
  end: string;
  htmlLink: string;
  attendees: string[];
}

/** GET /calendars/{cal}/events — calendarId defaults to GCAL_CALENDAR_ID / "primary". */
export interface ListEventsInput {
  calendarId?: string;
  timeMin?: string;
  timeMax?: string;
  limit?: number;
}

/** POST /calendars/{cal}/events */
export interface CreateEventInput {
  calendarId?: string;
  summary: string;
  start: string;
  end: string;
  description?: string;
  attendees?: string[];
}

/** Find the first free slot of `durationMinutes` within the next `withinDays`. */
export interface SuggestTimeInput {
  calendarId?: string;
  durationMinutes: number;
  withinDays?: number;
}

export interface SuggestTimeResult {
  start: string;
  end: string;
}

/** PATCH the current user's attendee responseStatus on an event. */
export interface RespondInput {
  calendarId?: string;
  eventId: string;
  response: "accepted" | "declined" | "tentative";
}

export interface RespondResult {
  eventId: string;
  response: string;
}

/** GET /calendars/{cal}/events/{eventId} — fetch a single event. */
export interface GetEventInput {
  calendarId?: string;
  eventId: string;
}

/**
 * PATCH /calendars/{cal}/events/{eventId} — partial update. Only the fields you
 * pass are changed; omit the rest.
 */
export interface UpdateEventInput {
  calendarId?: string;
  eventId: string;
  summary?: string;
  start?: string;
  end?: string;
  description?: string;
  attendees?: string[];
}

/** The changed fields of an event, without the addressing keys. */
export type EventPatch = Omit<UpdateEventInput, "calendarId" | "eventId">;

/** DELETE /calendars/{cal}/events/{eventId}. */
export interface DeleteEventInput {
  calendarId?: string;
  eventId: string;
}

export interface DeleteEventResult {
  eventId: string;
  deleted: true;
}

/** An ISO 8601 busy interval. */
export interface TimeInterval {
  start: string;
  end: string;
}

/**
 * POST /freeBusy — busy intervals for one or more calendars over a window.
 * `calendarIds` defaults to the single default calendar when omitted.
 */
export interface FindFreeBusyInput {
  timeMin: string;
  timeMax: string;
  calendarIds?: string[];
}

/** Busy intervals for a single calendar, flattened from the API's keyed map. */
export interface FreeBusyCalendar {
  calendarId: string;
  busy: TimeInterval[];
}

/** POST /calendars/{cal}/events/quickAdd — natural-language event create. */
export interface QuickAddInput {
  calendarId?: string;
  text: string;
}

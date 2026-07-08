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

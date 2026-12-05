// Typed models mirroring supabase/schema.sql.

export type PosterCategory =
  | "hackathon"
  | "gig"
  | "scholarship"
  | "workshop"
  | "competition"
  | "internship"
  | "other";

export type PosterSource = "whatsapp" | "telegram" | "web" | "demo";

export type ClashStatus = "free" | "clash" | "unknown";

export type TriageStatus = "inbox" | "saved" | "registered" | "passed";

export interface UserRow {
  id: string;
  whatsapp_phone: string | null;
  telegram_chat_id: string | null;
  dashboard_token: string;
  full_name: string | null;
  matric_no: string | null;
  email: string | null;
  faculty: string | null;
  phone_display: string | null;
  year_of_study: string | null;
  email_reminders_enabled: boolean;
  google_calendar_connected: boolean;
  google_refresh_token_encrypted: string | null;
  google_calendar_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface TimetableSlotRow {
  id: string;
  user_id: string;
  course_code: string;
  course_name: string | null;
  day_of_week: number; // ISO: 1=Mon ... 7=Sun
  start_time: string; // '14:00:00'
  end_time: string; // '16:00:00'
  venue: string | null;
  created_at: string;
}

export interface PosterClashDetail {
  course_code: string;
  course_name?: string | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
  venue?: string | null;
}

export interface PosterRow {
  id: string;
  user_id: string | null;
  source: PosterSource;
  image_url: string | null;
  raw_caption: string | null;

  title: string;
  category: PosterCategory;
  organizer: string | null;
  summary: string;
  event_start: string | null; // UTC ISO; interpreted in Asia/Kuala_Lumpur
  event_end: string | null;
  registration_deadline: string | null;
  venue: string | null;
  fee_or_pay: string | null;
  eligibility_notes: string | null;

  decoded_qr_url: string | null;
  extracted_url: string | null;
  primary_action_url: string | null;

  clash_status: ClashStatus;
  clash_details: PosterClashDetail[];

  triage_status: TriageStatus;
  reminded_24h_at: string | null;
  reminded_6h_at: string | null;

  created_at: string;
  updated_at: string;
}

export interface ProcessedWhatsappMessageRow {
  wamid: string;
  sender_phone: string;
  processed_at: string;
}

export interface Database {
  public: {
    Tables: {
      users: {
        Row: UserRow;
        Insert: Omit<UserRow, "created_at" | "updated_at"> &
          Partial<Pick<UserRow, "created_at" | "updated_at">>;
        Update: Partial<Omit<UserRow, "id" | "created_at">>;
      };
      timetable_slots: {
        Row: TimetableSlotRow;
        Insert: Omit<TimetableSlotRow, "id" | "created_at"> &
          Partial<Pick<TimetableSlotRow, "created_at">>;
        Update: Partial<Omit<TimetableSlotRow, "id" | "user_id" | "created_at">>;
      };
      posters: {
        Row: PosterRow;
        Insert: Omit<PosterRow, "created_at" | "updated_at"> &
          Partial<Pick<PosterRow, "created_at" | "updated_at">>;
        Update: Partial<Omit<PosterRow, "id" | "created_at">>;
      };
      processed_whatsapp_messages: {
        Row: ProcessedWhatsappMessageRow;
        Insert: Omit<ProcessedWhatsappMessageRow, "processed_at"> &
          Partial<Pick<ProcessedWhatsappMessageRow, "processed_at">>;
        Update: Partial<Omit<ProcessedWhatsappMessageRow, "wamid">>;
      };
    };
  };
}

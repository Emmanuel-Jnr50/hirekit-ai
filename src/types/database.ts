/**
 * Hand-written until `supabase gen types typescript` is run against the project.
 * Keep in sync with supabase/schema.sql.
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type PlanType = 'free' | 'monthly' | 'five_pack';
export type KitStatus = 'processing' | 'completed' | 'failed';

export interface ParsedCV {
  full_name: string | null;
  email: string | null;
  phone: string | null;
  location: string | null;
  summary: string | null;
  skills: string[];
  experience: Array<{
    company: string;
    title: string;
    start_date: string | null;
    end_date: string | null;
    bullets: string[];
  }>;
  education: Array<{
    school: string;
    degree: string | null;
    start_date: string | null;
    end_date: string | null;
  }>;
  projects: Array<{ name: string; description: string | null; link: string | null }>;
  certifications: string[];
  languages: string[];
}

export interface KitHighlight {
  /** Exact phrase from `tailored_cv` that should be marked as weak or missing. */
  text: string;
  /** Short, human-readable explanation shown on hover/focus. */
  reason?: string;
}

export interface KitResult {
  tailored_cv: string;
  cover_letter: string;
  match_score: number;
  missing_skills: string[];
  matched_skills: string[];
  /** Optional inline highlights for the tailored CV preview. */
  cv_highlights?: KitHighlight[];
  interview_questions: Array<{
    question: string;
    /** Natural, first-person answer grounded in the candidate's CV. */
    answer?: string;
    /** Short key points that support the answer. */
    outline: string[];
  }>;
}

export interface Database {
  __InternalSupabase: { PostgrestVersion: '12' };
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          email: string | null;
          full_name: string | null;
          avatar_url: string | null;
          country_code: string | null;
          cv_file_path: string | null;
          cv_file_name: string | null;
          cv_data: Json | null;
          cv_parsed_at: string | null;
          plan: PlanType;
          kit_credits: number;
          subscription_status: string | null;
          subscription_expires_at: string | null;
          paystack_customer_code: string | null;
          lemon_squeezy_customer_id: string | null;
          signup_event_sent: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          email?: string | null;
          full_name?: string | null;
          avatar_url?: string | null;
          country_code?: string | null;
          cv_file_path?: string | null;
          cv_file_name?: string | null;
          cv_data?: Json | null;
          cv_parsed_at?: string | null;
          plan?: PlanType;
          kit_credits?: number;
          subscription_status?: string | null;
          subscription_expires_at?: string | null;
          paystack_customer_code?: string | null;
          lemon_squeezy_customer_id?: string | null;
          signup_event_sent?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          email?: string | null;
          full_name?: string | null;
          avatar_url?: string | null;
          country_code?: string | null;
          cv_file_path?: string | null;
          cv_file_name?: string | null;
          cv_data?: Json | null;
          cv_parsed_at?: string | null;
          plan?: PlanType;
          kit_credits?: number;
          subscription_status?: string | null;
          subscription_expires_at?: string | null;
          paystack_customer_code?: string | null;
          lemon_squeezy_customer_id?: string | null;
          signup_event_sent?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      kits: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          job_url: string | null;
          job_description: string;
          source: 'url' | 'paste';
          tone: 'formal' | 'friendly' | 'confident';
          status: KitStatus;
          cv_snapshot: Json | null;
          result: Json | null;
          match_score: number | null;
          missing_skills: string[];
          error_message: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          title?: string;
          job_url?: string | null;
          job_description: string;
          source?: 'url' | 'paste';
          tone?: 'formal' | 'friendly' | 'confident';
          status?: KitStatus;
          cv_snapshot?: Json | null;
          result?: Json | null;
          match_score?: number | null;
          missing_skills?: string[];
          error_message?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          title?: string;
          job_url?: string | null;
          job_description?: string;
          source?: 'url' | 'paste';
          tone?: 'formal' | 'friendly' | 'confident';
          status?: KitStatus;
          cv_snapshot?: Json | null;
          result?: Json | null;
          match_score?: number | null;
          missing_skills?: string[];
          error_message?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'kits_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      feedback: {
        Row: {
          id: string;
          user_id: string | null;
          email: string | null;
          message: string;
          mood: 'love' | 'ok' | 'bug' | null;
          page: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          email?: string | null;
          message: string;
          mood?: 'love' | 'ok' | 'bug' | null;
          page?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string | null;
          email?: string | null;
          message?: string;
          mood?: 'love' | 'ok' | 'bug' | null;
          page?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'feedback_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      rate_limit_events: {
        Row: {
          id: number;
          user_id: string;
          kind: string;
          created_at: string;
        };
        Insert: {
          id?: number;
          user_id: string;
          kind: string;
          created_at?: string;
        };
        Update: {
          id?: number;
          user_id?: string;
          kind?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      webhook_events: {
        Row: {
          id: string;
          provider: 'paystack' | 'lemon_squeezy';
          event_type: string | null;
          payload: Json | null;
          created_at: string;
          processed_at: string | null;
        };
        Insert: {
          id: string;
          provider: 'paystack' | 'lemon_squeezy';
          event_type?: string | null;
          payload?: Json | null;
          created_at?: string;
          processed_at?: string | null;
        };
        Update: {
          id?: string;
          provider?: 'paystack' | 'lemon_squeezy';
          event_type?: string | null;
          payload?: Json | null;
          created_at?: string;
          processed_at?: string | null;
        };
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      check_rate_limit: {
        Args: {
          p_user_id: string;
          p_kind: string;
          p_limit: number;
          p_window_seconds: number;
        };
        Returns: boolean;
      };
    };
    Enums: {
      plan_type: PlanType;
      kit_status: KitStatus;
    };
    CompositeTypes: { [_ in never]: never };
  };
}

export type Profile = Database['public']['Tables']['profiles']['Row'];
export type Kit = Database['public']['Tables']['kits']['Row'];

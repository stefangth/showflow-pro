// GENERATED FILE. Do not edit.
// Source: src/integrations/supabase/types.ts
// Regenerate: npm run sync:mirrors
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      airtable_sync_log: {
        Row: {
          details: Json | null
          error_details: string | null
          held_count: number | null
          id: string
          imported_count: number | null
          new_count: number | null
          org_id: string
          records_processed: number | null
          status: string
          sync_type: string
          synced_at: string
          updated_count: number | null
        }
        ComputedFields: never
        Insert: {
          details?: Json | null
          error_details?: string | null
          held_count?: number | null
          id?: string
          imported_count?: number | null
          new_count?: number | null
          org_id: string
          records_processed?: number | null
          status: string
          sync_type: string
          synced_at?: string
          updated_count?: number | null
        }
        Update: {
          details?: Json | null
          error_details?: string | null
          held_count?: number | null
          id?: string
          imported_count?: number | null
          new_count?: number | null
          org_id?: string
          records_processed?: number | null
          status?: string
          sync_type?: string
          synced_at?: string
          updated_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "airtable_sync_log_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      airtable_sync_record_log: {
        Row: {
          action: string
          airtable_record_id: string | null
          created_at: string
          id: string
          org_id: string
          raw_fields: Json | null
          reason: string | null
          show_date_id: string | null
          sync_log_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          airtable_record_id?: string | null
          created_at?: string
          id?: string
          org_id: string
          raw_fields?: Json | null
          reason?: string | null
          show_date_id?: string | null
          sync_log_id: string
        }
        Update: {
          action?: string
          airtable_record_id?: string | null
          created_at?: string
          id?: string
          org_id?: string
          raw_fields?: Json | null
          reason?: string | null
          show_date_id?: string | null
          sync_log_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "airtable_sync_record_log_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "airtable_sync_record_log_show_date_id_fkey"
            columns: ["show_date_id"]
            isOneToOne: false
            referencedRelation: "show_dates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "airtable_sync_record_log_sync_log_id_fkey"
            columns: ["sync_log_id"]
            isOneToOne: false
            referencedRelation: "airtable_sync_log"
            referencedColumns: ["id"]
          },
        ]
      }
      app_settings: {
        Row: {
          created_at: string
          description: string | null
          id: string
          key: string
          org_id: string | null
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          key: string
          org_id?: string | null
          updated_at?: string
          updated_by?: string | null
          value: NonNullable<Json>
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          key?: string
          org_id?: string | null
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "app_settings_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      artist_skills: {
        Row: {
          artist_id: string
          created_at: string
          org_id: string
          skill_id: string
        }
        ComputedFields: never
        Insert: {
          artist_id: string
          created_at?: string
          org_id: string
          skill_id: string
        }
        Update: {
          artist_id?: string
          created_at?: string
          org_id?: string
          skill_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "artist_skills_artist_id_fkey"
            columns: ["artist_id"]
            isOneToOne: false
            referencedRelation: "artists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "artist_skills_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "artist_skills_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
        ]
      }
      artists: {
        Row: {
          bio: string | null
          cast_role: string | null
          created_at: string
          email: string | null
          id: string
          name: string
          org_id: string
          phone: string | null
          status: Database["public"]["Enums"]["artist_status"]
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          bio?: string | null
          cast_role?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name: string
          org_id: string
          phone?: string | null
          status?: Database["public"]["Enums"]["artist_status"]
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          bio?: string | null
          cast_role?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          org_id?: string
          phone?: string | null
          status?: Database["public"]["Enums"]["artist_status"]
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "artists_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      auth_link_throttle: {
        Row: {
          email: string
          last_sent_at: string
        }
        ComputedFields: never
        Insert: {
          email: string
          last_sent_at?: string
        }
        Update: {
          email?: string
          last_sent_at?: string
        }
        Relationships: []
      }
      blocked_dates: {
        Row: {
          artist_id: string
          created_at: string
          date: string
          id: string
          org_id: string
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          artist_id: string
          created_at?: string
          date: string
          id?: string
          org_id: string
          reason?: string | null
        }
        Update: {
          artist_id?: string
          created_at?: string
          date?: string
          id?: string
          org_id?: string
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "blocked_dates_artist_id_fkey"
            columns: ["artist_id"]
            isOneToOne: false
            referencedRelation: "artists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocked_dates_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      booking_audit_log: {
        Row: {
          action: string
          booking_id: string | null
          created_at: string
          details: Json | null
          id: string
          new_status: Database["public"]["Enums"]["booking_status"] | null
          old_status: Database["public"]["Enums"]["booking_status"] | null
          org_id: string
          performed_by: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          booking_id?: string | null
          created_at?: string
          details?: Json | null
          id?: string
          new_status?: Database["public"]["Enums"]["booking_status"] | null
          old_status?: Database["public"]["Enums"]["booking_status"] | null
          org_id: string
          performed_by?: string | null
        }
        Update: {
          action?: string
          booking_id?: string | null
          created_at?: string
          details?: Json | null
          id?: string
          new_status?: Database["public"]["Enums"]["booking_status"] | null
          old_status?: Database["public"]["Enums"]["booking_status"] | null
          org_id?: string
          performed_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "booking_audit_log_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_audit_log_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      bookings: {
        Row: {
          artist_id: string
          booked_by: string | null
          cancellation_reason: string | null
          cancelled_at: string | null
          confirmation_digest_sent_at: string | null
          confirmed_at: string | null
          created_at: string
          digest_sent_at: string | null
          fee_amount: number | null
          id: string
          is_understudy: boolean
          notes: string | null
          offer_expires_at: string | null
          offer_tier: number | null
          offered_at: string | null
          org_id: string
          reminder_sent_at: string | null
          show_date_id: string
          status: Database["public"]["Enums"]["booking_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          artist_id: string
          booked_by?: string | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          confirmation_digest_sent_at?: string | null
          confirmed_at?: string | null
          created_at?: string
          digest_sent_at?: string | null
          fee_amount?: number | null
          id?: string
          is_understudy?: boolean
          notes?: string | null
          offer_expires_at?: string | null
          offer_tier?: number | null
          offered_at?: string | null
          org_id: string
          reminder_sent_at?: string | null
          show_date_id: string
          status?: Database["public"]["Enums"]["booking_status"]
          updated_at?: string
        }
        Update: {
          artist_id?: string
          booked_by?: string | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          confirmation_digest_sent_at?: string | null
          confirmed_at?: string | null
          created_at?: string
          digest_sent_at?: string | null
          fee_amount?: number | null
          id?: string
          is_understudy?: boolean
          notes?: string | null
          offer_expires_at?: string | null
          offer_tier?: number | null
          offered_at?: string | null
          org_id?: string
          reminder_sent_at?: string | null
          show_date_id?: string
          status?: Database["public"]["Enums"]["booking_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bookings_artist_id_fkey"
            columns: ["artist_id"]
            isOneToOne: false
            referencedRelation: "artists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_show_date_id_fkey"
            columns: ["show_date_id"]
            isOneToOne: false
            referencedRelation: "show_dates"
            referencedColumns: ["id"]
          },
        ]
      }
      cast_city_priority: {
        Row: {
          cast_id: string
          city_id: string
          created_at: string
          id: string
          org_id: string
          priority: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cast_id: string
          city_id: string
          created_at?: string
          id?: string
          org_id: string
          priority: number
          updated_at?: string
        }
        Update: {
          cast_id?: string
          city_id?: string
          created_at?: string
          id?: string
          org_id?: string
          priority?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cast_city_priority_cast_id_fkey"
            columns: ["cast_id"]
            isOneToOne: false
            referencedRelation: "casts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cast_city_priority_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cast_city_priority_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      cast_members: {
        Row: {
          artist_id: string
          cast_id: string
          created_at: string
          id: string
          org_id: string
        }
        ComputedFields: never
        Insert: {
          artist_id: string
          cast_id: string
          created_at?: string
          id?: string
          org_id: string
        }
        Update: {
          artist_id?: string
          cast_id?: string
          created_at?: string
          id?: string
          org_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cast_members_artist_id_fkey"
            columns: ["artist_id"]
            isOneToOne: false
            referencedRelation: "artists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cast_members_cast_id_fkey"
            columns: ["cast_id"]
            isOneToOne: false
            referencedRelation: "casts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cast_members_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      cast_production_fees: {
        Row: {
          cast_id: string
          created_at: string
          currency: string
          fee_amount: number | null
          fee_basis: string
          id: string
          org_id: string
          show_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cast_id: string
          created_at?: string
          currency?: string
          fee_amount?: number | null
          fee_basis?: string
          id?: string
          org_id: string
          show_id: string
          updated_at?: string
        }
        Update: {
          cast_id?: string
          created_at?: string
          currency?: string
          fee_amount?: number | null
          fee_basis?: string
          id?: string
          org_id?: string
          show_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cast_production_fees_cast_id_fkey"
            columns: ["cast_id"]
            isOneToOne: false
            referencedRelation: "casts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cast_production_fees_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cast_production_fees_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
        ]
      }
      casts: {
        Row: {
          auto_kind: string | null
          auto_sync: boolean
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          name: string
          org_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auto_kind?: string | null
          auto_sync?: boolean
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name: string
          org_id: string
          updated_at?: string
        }
        Update: {
          auto_kind?: string | null
          auto_sync?: boolean
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name?: string
          org_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "casts_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_messages: {
        Row: {
          body: string
          chat_id: string
          created_at: string
          id: string
          org_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          chat_id: string
          created_at?: string
          id?: string
          org_id: string
          user_id: string
        }
        Update: {
          body?: string
          chat_id?: string
          created_at?: string
          id?: string
          org_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_chat_id_fkey"
            columns: ["chat_id"]
            isOneToOne: false
            referencedRelation: "chats"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      chats: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          org_id: string
          show_date_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          org_id: string
          show_date_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          org_id?: string
          show_date_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chats_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chats_show_date_id_fkey"
            columns: ["show_date_id"]
            isOneToOne: true
            referencedRelation: "show_dates"
            referencedColumns: ["id"]
          },
        ]
      }
      cities: {
        Row: {
          airtable_city_key: string | null
          airtable_record_id: string | null
          created_at: string
          id: string
          name: string
          org_id: string
          time_zone: string | null
        }
        ComputedFields: never
        Insert: {
          airtable_city_key?: string | null
          airtable_record_id?: string | null
          created_at?: string
          id?: string
          name: string
          org_id: string
          time_zone?: string | null
        }
        Update: {
          airtable_city_key?: string | null
          airtable_record_id?: string | null
          created_at?: string
          id?: string
          name?: string
          org_id?: string
          time_zone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cities_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      cron_health_dispatch: {
        Row: {
          dispatched_at: string
          id: number
          job_name: string
          request_id: number
        }
        ComputedFields: never
        Insert: {
          dispatched_at?: string
          id?: number
          job_name: string
          request_id: number
        }
        Update: {
          dispatched_at?: string
          id?: number
          job_name?: string
          request_id?: number
        }
        Relationships: []
      }
      cron_health_log: {
        Row: {
          error: string | null
          id: number
          job_name: string
          observed_at: string
          status_code: number | null
        }
        ComputedFields: never
        Insert: {
          error?: string | null
          id?: number
          job_name: string
          observed_at?: string
          status_code?: number | null
        }
        Update: {
          error?: string | null
          id?: number
          job_name?: string
          observed_at?: string
          status_code?: number | null
        }
        Relationships: []
      }
      cron_health_state: {
        Row: {
          alerted_at: string | null
          consecutive_failures: number
          job_name: string
          last_dispatched_at: string | null
          last_error: string | null
          last_observation_key: string | null
          last_ok_at: string | null
          last_response_at: string | null
          last_status_code: number | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alerted_at?: string | null
          consecutive_failures?: number
          job_name: string
          last_dispatched_at?: string | null
          last_error?: string | null
          last_observation_key?: string | null
          last_ok_at?: string | null
          last_response_at?: string | null
          last_status_code?: number | null
          status?: string
          updated_at?: string
        }
        Update: {
          alerted_at?: string | null
          consecutive_failures?: number
          job_name?: string
          last_dispatched_at?: string | null
          last_error?: string | null
          last_observation_key?: string | null
          last_ok_at?: string | null
          last_response_at?: string | null
          last_status_code?: number | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      custom_field_definitions: {
        Row: {
          created_at: string
          entity: string
          filterable: boolean
          id: string
          key: string
          label: string
          options: Json | null
          org_id: string
          sortable: boolean
          source: string
          source_field: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entity?: string
          filterable?: boolean
          id?: string
          key: string
          label: string
          options?: Json | null
          org_id: string
          sortable?: boolean
          source?: string
          source_field: string
          type: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          entity?: string
          filterable?: boolean
          id?: string
          key?: string
          label?: string
          options?: Json | null
          org_id?: string
          sortable?: boolean
          source?: string
          source_field?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "custom_field_definitions_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      demo_captured_sends: {
        Row: {
          created_at: string
          id: string
          kind: string
          org_id: string
          preview_html: string | null
          storage_path: string | null
          subject: string | null
          to_label: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          org_id: string
          preview_html?: string | null
          storage_path?: string | null
          subject?: string | null
          to_label?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          org_id?: string
          preview_html?: string | null
          storage_path?: string | null
          subject?: string | null
          to_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "demo_captured_sends_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      demo_sandbox_links: {
        Row: {
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          org_id: string
          revoked_at: string | null
          token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          org_id: string
          revoked_at?: string | null
          token?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          org_id?: string
          revoked_at?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "demo_sandbox_links_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      demo_state: {
        Row: {
          cue_targets: NonNullable<Json>
          current_scene_id: string | null
          org_id: string
          prospect_label: string | null
          script_id: string | null
          seeded_on: string
          sim_now: string | null
          updated_at: string
          volume: string
        }
        ComputedFields: never
        Insert: {
          cue_targets?: NonNullable<Json>
          current_scene_id?: string | null
          org_id: string
          prospect_label?: string | null
          script_id?: string | null
          seeded_on?: string
          sim_now?: string | null
          updated_at?: string
          volume?: string
        }
        Update: {
          cue_targets?: NonNullable<Json>
          current_scene_id?: string | null
          org_id?: string
          prospect_label?: string | null
          script_id?: string | null
          seeded_on?: string
          sim_now?: string | null
          updated_at?: string
          volume?: string
        }
        Relationships: [
          {
            foreignKeyName: "demo_state_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      email_health_state: {
        Row: {
          id: boolean
          last_alerted_at: string | null
          last_state: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          last_alerted_at?: string | null
          last_state?: string
          updated_at?: string
        }
        Update: {
          id?: boolean
          last_alerted_at?: string | null
          last_state?: string
          updated_at?: string
        }
        Relationships: []
      }
      email_send_log: {
        Row: {
          bounced_at: string | null
          complained_at: string | null
          created_at: string
          delayed_at: string | null
          delivered_at: string | null
          error_message: string | null
          id: string
          message_id: string
          metadata: NonNullable<Json>
          org_id: string | null
          recipient_email: string
          resend_id: string | null
          sent_at: string | null
          status: string
          template_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bounced_at?: string | null
          complained_at?: string | null
          created_at?: string
          delayed_at?: string | null
          delivered_at?: string | null
          error_message?: string | null
          id?: string
          message_id: string
          metadata?: NonNullable<Json>
          org_id?: string | null
          recipient_email: string
          resend_id?: string | null
          sent_at?: string | null
          status?: string
          template_name: string
          updated_at?: string
        }
        Update: {
          bounced_at?: string | null
          complained_at?: string | null
          created_at?: string
          delayed_at?: string | null
          delivered_at?: string | null
          error_message?: string | null
          id?: string
          message_id?: string
          metadata?: NonNullable<Json>
          org_id?: string | null
          recipient_email?: string
          resend_id?: string | null
          sent_at?: string | null
          status?: string
          template_name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_send_log_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          token: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      health_daily: {
        Row: {
          day: string
          failures: number
          fn: string
          p95_ms: number | null
          rejected: number
          runs: number
          unauthorized: number
          updated_at: string
          worst_status: number | null
        }
        ComputedFields: never
        Insert: {
          day: string
          failures?: number
          fn: string
          p95_ms?: number | null
          rejected?: number
          runs?: number
          unauthorized?: number
          updated_at?: string
          worst_status?: number | null
        }
        Update: {
          day?: string
          failures?: number
          fn?: string
          p95_ms?: number | null
          rejected?: number
          runs?: number
          unauthorized?: number
          updated_at?: string
          worst_status?: number | null
        }
        Relationships: []
      }
      hire_order_dates: {
        Row: {
          hire_order_id: string
          org_id: string
          position: number
          show_date_id: string
        }
        ComputedFields: never
        Insert: {
          hire_order_id: string
          org_id: string
          position: number
          show_date_id: string
        }
        Update: {
          hire_order_id?: string
          org_id?: string
          position?: number
          show_date_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hire_order_dates_hire_order_id_fkey"
            columns: ["hire_order_id"]
            isOneToOne: false
            referencedRelation: "hire_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hire_order_dates_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hire_order_dates_show_date_id_fkey"
            columns: ["show_date_id"]
            isOneToOne: false
            referencedRelation: "show_dates"
            referencedColumns: ["id"]
          },
        ]
      }
      hire_order_imports: {
        Row: {
          created_at: string
          created_by: string | null
          file_name: string | null
          id: string
          mapping: NonNullable<Json>
          org_id: string
          row_count: number
          source: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          file_name?: string | null
          id?: string
          mapping: NonNullable<Json>
          org_id: string
          row_count: number
          source: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          file_name?: string | null
          id?: string
          mapping?: NonNullable<Json>
          org_id?: string
          row_count?: number
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "hire_order_imports_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      hire_order_signatures: {
        Row: {
          consent_text: string
          created_at: string
          document_sha256: string | null
          hire_order_id: string
          id: string
          ip: string | null
          method: string
          org_id: string
          signature_image_path: string | null
          signed_at: string
          signer_email: string | null
          signer_name: string
          signer_user_id: string | null
          typed_name: string | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          consent_text: string
          created_at?: string
          document_sha256?: string | null
          hire_order_id: string
          id?: string
          ip?: string | null
          method: string
          org_id: string
          signature_image_path?: string | null
          signed_at: string
          signer_email?: string | null
          signer_name: string
          signer_user_id?: string | null
          typed_name?: string | null
          user_agent?: string | null
        }
        Update: {
          consent_text?: string
          created_at?: string
          document_sha256?: string | null
          hire_order_id?: string
          id?: string
          ip?: string | null
          method?: string
          org_id?: string
          signature_image_path?: string | null
          signed_at?: string
          signer_email?: string | null
          signer_name?: string
          signer_user_id?: string | null
          typed_name?: string | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hire_order_signatures_hire_order_id_fkey"
            columns: ["hire_order_id"]
            isOneToOne: true
            referencedRelation: "hire_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hire_order_signatures_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      hire_orders: {
        Row: {
          agent_email: string | null
          agent_name: string | null
          artist_id: string | null
          booking_id: string | null
          countersign_mode: string | null
          countersigned_at: string | null
          created_at: string
          created_by: string | null
          data: NonNullable<Json>
          documenso_envelope_id: string | null
          fee_amount: number | null
          fee_currency: string
          id: string
          import_id: string | null
          issue_snapshot: Json | null
          issued_at: string | null
          issued_pdf_sha256: string | null
          last_sent_at: string | null
          order_no: string
          org_id: string
          pdf_path: string | null
          show_date_id: string | null
          signed_pdf_path: string | null
          status: Database["public"]["Enums"]["hire_order_status"]
          terms_variant: string
          updated_at: string
          viewed_at: string | null
        }
        ComputedFields: never
        Insert: {
          agent_email?: string | null
          agent_name?: string | null
          artist_id?: string | null
          booking_id?: string | null
          countersign_mode?: string | null
          countersigned_at?: string | null
          created_at?: string
          created_by?: string | null
          data: NonNullable<Json>
          documenso_envelope_id?: string | null
          fee_amount?: number | null
          fee_currency?: string
          id?: string
          import_id?: string | null
          issue_snapshot?: Json | null
          issued_at?: string | null
          issued_pdf_sha256?: string | null
          last_sent_at?: string | null
          order_no: string
          org_id: string
          pdf_path?: string | null
          show_date_id?: string | null
          signed_pdf_path?: string | null
          status?: Database["public"]["Enums"]["hire_order_status"]
          terms_variant?: string
          updated_at?: string
          viewed_at?: string | null
        }
        Update: {
          agent_email?: string | null
          agent_name?: string | null
          artist_id?: string | null
          booking_id?: string | null
          countersign_mode?: string | null
          countersigned_at?: string | null
          created_at?: string
          created_by?: string | null
          data?: NonNullable<Json>
          documenso_envelope_id?: string | null
          fee_amount?: number | null
          fee_currency?: string
          id?: string
          import_id?: string | null
          issue_snapshot?: Json | null
          issued_at?: string | null
          issued_pdf_sha256?: string | null
          last_sent_at?: string | null
          order_no?: string
          org_id?: string
          pdf_path?: string | null
          show_date_id?: string | null
          signed_pdf_path?: string | null
          status?: Database["public"]["Enums"]["hire_order_status"]
          terms_variant?: string
          updated_at?: string
          viewed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hire_orders_artist_id_fkey"
            columns: ["artist_id"]
            isOneToOne: false
            referencedRelation: "artists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hire_orders_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hire_orders_import_id_fkey"
            columns: ["import_id"]
            isOneToOne: false
            referencedRelation: "hire_order_imports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hire_orders_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hire_orders_show_date_id_fkey"
            columns: ["show_date_id"]
            isOneToOne: false
            referencedRelation: "show_dates"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_preferences: {
        Row: {
          prefs: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          prefs?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          prefs?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          created_at: string
          id: string
          message: string | null
          org_id: string | null
          read: boolean
          related_entity_id: string | null
          related_entity_type: string | null
          title: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message?: string | null
          org_id?: string | null
          read?: boolean
          related_entity_id?: string | null
          related_entity_type?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string | null
          org_id?: string | null
          read?: boolean
          related_entity_id?: string | null
          related_entity_type?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      org_capabilities: {
        Row: {
          capability: string
          enabled: boolean
          org_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          capability: string
          enabled: boolean
          org_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          capability?: string
          enabled?: boolean
          org_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "org_capabilities_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      org_capability_policies: {
        Row: {
          capability: string
          enabled: boolean | null
          locked: boolean
          org_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          capability: string
          enabled?: boolean | null
          locked?: boolean
          org_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          capability?: string
          enabled?: boolean | null
          locked?: boolean
          org_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "org_capability_policies_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      org_entitlements: {
        Row: {
          enabled: boolean
          feature: string
          org_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          enabled: boolean
          feature: string
          org_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          enabled?: boolean
          feature?: string
          org_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "org_entitlements_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      org_invitations: {
        Row: {
          accepted_at: string | null
          artist_id: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          last_auth_exchange_at: string | null
          last_resent_at: string | null
          org_id: string
          resent_count: number
          role: Database["public"]["Enums"]["app_role"]
          status: string
          token: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          artist_id?: string | null
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          last_auth_exchange_at?: string | null
          last_resent_at?: string | null
          org_id: string
          resent_count?: number
          role: Database["public"]["Enums"]["app_role"]
          status?: string
          token?: string
        }
        Update: {
          accepted_at?: string | null
          artist_id?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          last_auth_exchange_at?: string | null
          last_resent_at?: string | null
          org_id?: string
          resent_count?: number
          role?: Database["public"]["Enums"]["app_role"]
          status?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_invitations_artist_id_fkey"
            columns: ["artist_id"]
            isOneToOne: false
            referencedRelation: "artists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "org_invitations_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      org_member_removals: {
        Row: {
          display_name: string | null
          email: string | null
          org_id: string
          removed_at: string
          removed_by: string | null
          roles: Database["public"]["Enums"]["app_role"][]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          display_name?: string | null
          email?: string | null
          org_id: string
          removed_at?: string
          removed_by?: string | null
          roles: Database["public"]["Enums"]["app_role"][]
          user_id: string
        }
        Update: {
          display_name?: string | null
          email?: string | null
          org_id?: string
          removed_at?: string
          removed_by?: string | null
          roles?: Database["public"]["Enums"]["app_role"][]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_member_removals_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      org_memberships: {
        Row: {
          created_at: string
          id: string
          org_id: string
          role: Database["public"]["Enums"]["app_role"]
          sample_until: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          org_id: string
          role: Database["public"]["Enums"]["app_role"]
          sample_until?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          org_id?: string
          role?: Database["public"]["Enums"]["app_role"]
          sample_until?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_memberships_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          is_demo: boolean
          name: string
          org_kind: string
          org_kind_set_at: string | null
          sample_kind: string | null
          sample_lang: string | null
          sample_opened_at: string | null
          slug: string
          status: string
          time_zone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_demo?: boolean
          name: string
          org_kind?: string
          org_kind_set_at?: string | null
          sample_kind?: string | null
          sample_lang?: string | null
          sample_opened_at?: string | null
          slug: string
          status?: string
          time_zone?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_demo?: boolean
          name?: string
          org_kind?: string
          org_kind_set_at?: string | null
          sample_kind?: string | null
          sample_lang?: string | null
          sample_opened_at?: string | null
          slug?: string
          status?: string
          time_zone?: string
          updated_at?: string
        }
        Relationships: []
      }
      platform_admins: {
        Row: {
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      platform_audit_log: {
        Row: {
          action: string
          actor_user_id: string
          created_at: string
          detail: Json | null
          id: string
          org_id: string | null
          target_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id: string
          created_at?: string
          detail?: Json | null
          id?: string
          org_id?: string | null
          target_user_id?: string | null
        }
        Update: {
          action?: string
          actor_user_id?: string
          created_at?: string
          detail?: Json | null
          id?: string
          org_id?: string | null
          target_user_id?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          clock: string | null
          created_at: string
          date_order: string | null
          detected_time_zone: string | null
          display_name: string | null
          id: string
          phone: string | null
          time_zone: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          clock?: string | null
          created_at?: string
          date_order?: string | null
          detected_time_zone?: string | null
          display_name?: string | null
          id?: string
          phone?: string | null
          time_zone?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          clock?: string | null
          created_at?: string
          date_order?: string | null
          detected_time_zone?: string | null
          display_name?: string | null
          id?: string
          phone?: string | null
          time_zone?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      public_link_throttle: {
        Row: {
          bucket: string
          hits: number
          window_start: string
        }
        ComputedFields: never
        Insert: {
          bucket: string
          hits?: number
          window_start?: string
        }
        Update: {
          bucket?: string
          hits?: number
          window_start?: string
        }
        Relationships: []
      }
      run_of_show_live: {
        Row: {
          caller_user_id: string | null
          current_row_id: string | null
          current_started_at: string | null
          ended_at: string | null
          keep_times: boolean
          last_activity_at: string | null
          org_id: string
          paused_at: string | null
          paused_seconds: number
          planned_start_at: string | null
          run_id: string | null
          session: number | null
          sheet_id: string
          show_started_at: string | null
          state: string
          step_seq: number
          updated_at: string
          run_of_show_live_running: boolean | null
        }
        ComputedFields: "run_of_show_live_running"
        Insert: {
          caller_user_id?: string | null
          current_row_id?: string | null
          current_started_at?: string | null
          ended_at?: string | null
          keep_times?: boolean
          last_activity_at?: string | null
          org_id: string
          paused_at?: string | null
          paused_seconds?: number
          planned_start_at?: string | null
          run_id?: string | null
          session?: number | null
          sheet_id: string
          show_started_at?: string | null
          state?: string
          step_seq?: number
          updated_at?: string
        }
        Update: {
          caller_user_id?: string | null
          current_row_id?: string | null
          current_started_at?: string | null
          ended_at?: string | null
          keep_times?: boolean
          last_activity_at?: string | null
          org_id?: string
          paused_at?: string | null
          paused_seconds?: number
          planned_start_at?: string | null
          run_id?: string | null
          session?: number | null
          sheet_id?: string
          show_started_at?: string | null
          state?: string
          step_seq?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "run_of_show_live_current_row_id_fkey"
            columns: ["current_row_id"]
            isOneToOne: false
            referencedRelation: "run_of_show_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "run_of_show_live_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "run_of_show_live_sheet_id_fkey"
            columns: ["sheet_id"]
            isOneToOne: true
            referencedRelation: "run_of_show_sheets"
            referencedColumns: ["id"]
          },
        ]
      }
      run_of_show_live_log: {
        Row: {
          ended_at: string | null
          id: string
          org_id: string
          paused_seconds: number
          planned_seconds: number
          row_id: string | null
          run_id: string
          sheet_id: string
          started_at: string
          title: string
        }
        ComputedFields: never
        Insert: {
          ended_at?: string | null
          id?: string
          org_id: string
          paused_seconds?: number
          planned_seconds: number
          row_id?: string | null
          run_id: string
          sheet_id: string
          started_at: string
          title: string
        }
        Update: {
          ended_at?: string | null
          id?: string
          org_id?: string
          paused_seconds?: number
          planned_seconds?: number
          row_id?: string | null
          run_id?: string
          sheet_id?: string
          started_at?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "run_of_show_live_log_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "run_of_show_live_log_row_id_fkey"
            columns: ["row_id"]
            isOneToOne: false
            referencedRelation: "run_of_show_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "run_of_show_live_log_sheet_id_fkey"
            columns: ["sheet_id"]
            isOneToOne: false
            referencedRelation: "run_of_show_sheets"
            referencedColumns: ["id"]
          },
        ]
      }
      run_of_show_row_artists: {
        Row: {
          artist_id: string
          created_at: string
          id: string
          org_id: string
          row_id: string
        }
        ComputedFields: never
        Insert: {
          artist_id: string
          created_at?: string
          id?: string
          org_id: string
          row_id: string
        }
        Update: {
          artist_id?: string
          created_at?: string
          id?: string
          org_id?: string
          row_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "run_of_show_row_artists_artist_id_fkey"
            columns: ["artist_id"]
            isOneToOne: false
            referencedRelation: "artists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "run_of_show_row_artists_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "run_of_show_row_artists_row_id_fkey"
            columns: ["row_id"]
            isOneToOne: false
            referencedRelation: "run_of_show_rows"
            referencedColumns: ["id"]
          },
        ]
      }
      run_of_show_rows: {
        Row: {
          cells: NonNullable<Json>
          created_at: string
          duration_seconds: number | null
          id: string
          kind: string
          org_id: string
          position: number
          sheet_id: string
          source_segment_id: string | null
          timed: boolean
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cells?: NonNullable<Json>
          created_at?: string
          duration_seconds?: number | null
          id?: string
          kind: string
          org_id: string
          position: number
          sheet_id: string
          source_segment_id?: string | null
          timed?: boolean
          title?: string
          updated_at?: string
        }
        Update: {
          cells?: NonNullable<Json>
          created_at?: string
          duration_seconds?: number | null
          id?: string
          kind?: string
          org_id?: string
          position?: number
          sheet_id?: string
          source_segment_id?: string | null
          timed?: boolean
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "run_of_show_rows_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "run_of_show_rows_sheet_id_fkey"
            columns: ["sheet_id"]
            isOneToOne: false
            referencedRelation: "run_of_show_sheets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "run_of_show_rows_source_segment_id_fkey"
            columns: ["source_segment_id"]
            isOneToOne: false
            referencedRelation: "run_of_show_segments"
            referencedColumns: ["id"]
          },
        ]
      }
      run_of_show_segments: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string
          org_id: string
          row_count: number
          rows: NonNullable<Json>
          total_seconds: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          org_id: string
          row_count: number
          rows: NonNullable<Json>
          total_seconds?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          org_id?: string
          row_count?: number
          rows?: NonNullable<Json>
          total_seconds?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "run_of_show_segments_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      run_of_show_share_links: {
        Row: {
          columns: NonNullable<Json>
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          kind: string
          name: string | null
          org_id: string
          revoked_at: string | null
          share_files: boolean
          sheet_id: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          columns?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          kind?: string
          name?: string | null
          org_id: string
          revoked_at?: string | null
          share_files?: boolean
          sheet_id: string
          token_hash?: string
        }
        Update: {
          columns?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          kind?: string
          name?: string | null
          org_id?: string
          revoked_at?: string | null
          share_files?: boolean
          sheet_id?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "run_of_show_share_links_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "run_of_show_share_links_sheet_id_fkey"
            columns: ["sheet_id"]
            isOneToOne: false
            referencedRelation: "run_of_show_sheets"
            referencedColumns: ["id"]
          },
        ]
      }
      run_of_show_sheets: {
        Row: {
          builtin_columns: NonNullable<Json>
          column_order: NonNullable<Json>
          columns: NonNullable<Json>
          copied_from_sheet_id: string | null
          copied_from_template_id: string | null
          created_at: string
          created_by: string | null
          id: string
          live_notes_column: string | null
          org_id: string
          show_date_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          builtin_columns?: NonNullable<Json>
          column_order?: NonNullable<Json>
          columns?: NonNullable<Json>
          copied_from_sheet_id?: string | null
          copied_from_template_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          live_notes_column?: string | null
          org_id: string
          show_date_id: string
          updated_at?: string
        }
        Update: {
          builtin_columns?: NonNullable<Json>
          column_order?: NonNullable<Json>
          columns?: NonNullable<Json>
          copied_from_sheet_id?: string | null
          copied_from_template_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          live_notes_column?: string | null
          org_id?: string
          show_date_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "run_of_show_sheets_copied_from_sheet_id_fkey"
            columns: ["copied_from_sheet_id"]
            isOneToOne: false
            referencedRelation: "run_of_show_sheets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "run_of_show_sheets_copied_from_template_id_fkey"
            columns: ["copied_from_template_id"]
            isOneToOne: false
            referencedRelation: "run_of_show_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "run_of_show_sheets_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "run_of_show_sheets_show_date_id_fkey"
            columns: ["show_date_id"]
            isOneToOne: true
            referencedRelation: "show_dates"
            referencedColumns: ["id"]
          },
        ]
      }
      run_of_show_templates: {
        Row: {
          builtin_columns: NonNullable<Json>
          column_order: NonNullable<Json>
          columns: NonNullable<Json>
          created_at: string
          created_by: string | null
          default_show_id: string | null
          description: string | null
          id: string
          name: string
          org_id: string
          row_count: number
          rows: NonNullable<Json>
          total_seconds: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          builtin_columns?: NonNullable<Json>
          column_order?: NonNullable<Json>
          columns?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          default_show_id?: string | null
          description?: string | null
          id?: string
          name: string
          org_id: string
          row_count: number
          rows: NonNullable<Json>
          total_seconds?: number
          updated_at?: string
        }
        Update: {
          builtin_columns?: NonNullable<Json>
          column_order?: NonNullable<Json>
          columns?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          default_show_id?: string | null
          description?: string | null
          id?: string
          name?: string
          org_id?: string
          row_count?: number
          rows?: NonNullable<Json>
          total_seconds?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "run_of_show_templates_default_show_id_fkey"
            columns: ["default_show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "run_of_show_templates_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      run_of_show_version_artists: {
        Row: {
          artist_id: string
          org_id: string
          version_id: string
        }
        ComputedFields: never
        Insert: {
          artist_id: string
          org_id: string
          version_id: string
        }
        Update: {
          artist_id?: string
          org_id?: string
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "run_of_show_version_artists_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "run_of_show_version_artists_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "run_of_show_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      run_of_show_version_editors: {
        Row: {
          org_id: string
          user_id: string
          version_id: string
        }
        ComputedFields: never
        Insert: {
          org_id: string
          user_id: string
          version_id: string
        }
        Update: {
          org_id?: string
          user_id?: string
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "run_of_show_version_editors_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "run_of_show_version_editors_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "run_of_show_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      run_of_show_versions: {
        Row: {
          created_at: string
          created_by: string | null
          ended: boolean
          id: string
          kind: string
          label: string | null
          last_edit_at: string
          meta: NonNullable<Json>
          org_id: string
          reason: string | null
          sheet_id: string
          snapshot: NonNullable<Json>
          summary: Json | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          ended?: boolean
          id?: string
          kind: string
          label?: string | null
          last_edit_at?: string
          meta?: NonNullable<Json>
          org_id: string
          reason?: string | null
          sheet_id: string
          snapshot: NonNullable<Json>
          summary?: Json | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          ended?: boolean
          id?: string
          kind?: string
          label?: string | null
          last_edit_at?: string
          meta?: NonNullable<Json>
          org_id?: string
          reason?: string | null
          sheet_id?: string
          snapshot?: NonNullable<Json>
          summary?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "run_of_show_versions_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "run_of_show_versions_sheet_id_fkey"
            columns: ["sheet_id"]
            isOneToOne: false
            referencedRelation: "run_of_show_sheets"
            referencedColumns: ["id"]
          },
        ]
      }
      sample_state: {
        Row: {
          artist_name: string
          artist_user_id: string | null
          org_id: string
          seed_version: number
          seeded_on: string | null
        }
        ComputedFields: never
        Insert: {
          artist_name: string
          artist_user_id?: string | null
          org_id: string
          seed_version?: number
          seeded_on?: string | null
        }
        Update: {
          artist_name?: string
          artist_user_id?: string | null
          org_id?: string
          seed_version?: number
          seeded_on?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sample_state_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      settings_audit_log: {
        Row: {
          actor: string | null
          created_at: string
          id: string
          key: string
          new_value: Json | null
          old_value: Json | null
          org_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor?: string | null
          created_at?: string
          id?: string
          key: string
          new_value?: Json | null
          old_value?: Json | null
          org_id?: string | null
        }
        Update: {
          actor?: string | null
          created_at?: string
          id?: string
          key?: string
          new_value?: Json | null
          old_value?: Json | null
          org_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "settings_audit_log_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      show_assignments: {
        Row: {
          city_id: string | null
          created_at: string
          id: string
          org_id: string
          producer_user_id: string
          program: string
          sub_program: string | null
        }
        ComputedFields: never
        Insert: {
          city_id?: string | null
          created_at?: string
          id?: string
          org_id: string
          producer_user_id: string
          program: string
          sub_program?: string | null
        }
        Update: {
          city_id?: string | null
          created_at?: string
          id?: string
          org_id?: string
          producer_user_id?: string
          program?: string
          sub_program?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "show_assignments_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_assignments_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      show_cast_eligibility: {
        Row: {
          cast_id: string
          city_id: string
          created_at: string
          id: string
          org_id: string
          priority: number | null
          show_id: string
        }
        ComputedFields: never
        Insert: {
          cast_id: string
          city_id: string
          created_at?: string
          id?: string
          org_id: string
          priority?: number | null
          show_id: string
        }
        Update: {
          cast_id?: string
          city_id?: string
          created_at?: string
          id?: string
          org_id?: string
          priority?: number | null
          show_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "show_cast_eligibility_cast_id_fkey"
            columns: ["cast_id"]
            isOneToOne: false
            referencedRelation: "casts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_cast_eligibility_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_cast_eligibility_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_cast_eligibility_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
        ]
      }
      show_date_cast_eligibility: {
        Row: {
          cast_id: string
          created_at: string
          id: string
          org_id: string
          show_date_id: string
        }
        ComputedFields: never
        Insert: {
          cast_id: string
          created_at?: string
          id?: string
          org_id: string
          show_date_id: string
        }
        Update: {
          cast_id?: string
          created_at?: string
          id?: string
          org_id?: string
          show_date_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "show_date_cast_eligibility_cast_id_fkey"
            columns: ["cast_id"]
            isOneToOne: false
            referencedRelation: "casts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_date_cast_eligibility_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_date_cast_eligibility_show_date_id_fkey"
            columns: ["show_date_id"]
            isOneToOne: false
            referencedRelation: "show_dates"
            referencedColumns: ["id"]
          },
        ]
      }
      show_date_change_log: {
        Row: {
          change_type: string
          created_at: string
          digested_at: string | null
          id: string
          new_value: string | null
          old_value: string | null
          org_id: string
          session_slot: number | null
          show_date_id: string
        }
        ComputedFields: never
        Insert: {
          change_type: string
          created_at?: string
          digested_at?: string | null
          id?: string
          new_value?: string | null
          old_value?: string | null
          org_id: string
          session_slot?: number | null
          show_date_id: string
        }
        Update: {
          change_type?: string
          created_at?: string
          digested_at?: string | null
          id?: string
          new_value?: string | null
          old_value?: string | null
          org_id?: string
          session_slot?: number | null
          show_date_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "show_date_change_log_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_date_change_log_show_date_id_fkey"
            columns: ["show_date_id"]
            isOneToOne: false
            referencedRelation: "show_dates"
            referencedColumns: ["id"]
          },
        ]
      }
      show_date_offer_tiers: {
        Row: {
          closed_at: string | null
          escalation_notified_at: string | null
          id: string
          opened_at: string
          opened_by: string | null
          org_id: string
          show_date_id: string
          tier: number
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          escalation_notified_at?: string | null
          id?: string
          opened_at?: string
          opened_by?: string | null
          org_id: string
          show_date_id: string
          tier: number
        }
        Update: {
          closed_at?: string | null
          escalation_notified_at?: string | null
          id?: string
          opened_at?: string
          opened_by?: string | null
          org_id?: string
          show_date_id?: string
          tier?: number
        }
        Relationships: [
          {
            foreignKeyName: "show_date_offer_tiers_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_date_offer_tiers_show_date_id_fkey"
            columns: ["show_date_id"]
            isOneToOne: false
            referencedRelation: "show_dates"
            referencedColumns: ["id"]
          },
        ]
      }
      show_date_required_skills: {
        Row: {
          created_at: string
          id: string
          org_id: string
          show_date_id: string
          skill_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          org_id: string
          show_date_id: string
          skill_id: string
        }
        Update: {
          created_at?: string
          id?: string
          org_id?: string
          show_date_id?: string
          skill_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "show_date_required_skills_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_date_required_skills_show_date_id_fkey"
            columns: ["show_date_id"]
            isOneToOne: false
            referencedRelation: "show_dates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_date_required_skills_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
        ]
      }
      show_date_skill_drops: {
        Row: {
          created_at: string
          id: string
          org_id: string
          show_date_id: string
          skill_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          org_id: string
          show_date_id: string
          skill_id: string
        }
        Update: {
          created_at?: string
          id?: string
          org_id?: string
          show_date_id?: string
          skill_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "show_date_skill_drops_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_date_skill_drops_show_date_id_fkey"
            columns: ["show_date_id"]
            isOneToOne: false
            referencedRelation: "show_dates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_date_skill_drops_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
        ]
      }
      show_dates: {
        Row: {
          airtable_record_id: string | null
          cancellation_reason: string | null
          cast_notified_at: string | null
          city_id: string | null
          created_at: string
          custom: NonNullable<Json>
          date: string
          duration_minutes: number | null
          id: string
          notes: string | null
          org_id: string
          session_1: string | null
          session_2: string | null
          session_3: string | null
          show_id: string
          source: string | null
          status: Database["public"]["Enums"]["show_date_status"]
          updated_at: string
          venue: string | null
        }
        ComputedFields: never
        Insert: {
          airtable_record_id?: string | null
          cancellation_reason?: string | null
          cast_notified_at?: string | null
          city_id?: string | null
          created_at?: string
          custom?: NonNullable<Json>
          date: string
          duration_minutes?: number | null
          id?: string
          notes?: string | null
          org_id: string
          session_1?: string | null
          session_2?: string | null
          session_3?: string | null
          show_id: string
          source?: string | null
          status?: Database["public"]["Enums"]["show_date_status"]
          updated_at?: string
          venue?: string | null
        }
        Update: {
          airtable_record_id?: string | null
          cancellation_reason?: string | null
          cast_notified_at?: string | null
          city_id?: string | null
          created_at?: string
          custom?: NonNullable<Json>
          date?: string
          duration_minutes?: number | null
          id?: string
          notes?: string | null
          org_id?: string
          session_1?: string | null
          session_2?: string | null
          session_3?: string | null
          show_id?: string
          source?: string | null
          status?: Database["public"]["Enums"]["show_date_status"]
          updated_at?: string
          venue?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "show_dates_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_dates_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_dates_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
        ]
      }
      show_required_skills: {
        Row: {
          created_at: string
          id: string
          org_id: string
          show_id: string
          skill_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          org_id: string
          show_id: string
          skill_id: string
        }
        Update: {
          created_at?: string
          id?: string
          org_id?: string
          show_id?: string
          skill_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "show_required_skills_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_required_skills_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_required_skills_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
        ]
      }
      show_slot_required_skills: {
        Row: {
          created_at: string
          id: string
          org_id: string
          skill_id: string
          slot_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          org_id: string
          skill_id: string
          slot_id: string
        }
        Update: {
          created_at?: string
          id?: string
          org_id?: string
          skill_id?: string
          slot_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "show_slot_required_skills_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_slot_required_skills_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_slot_required_skills_slot_id_fkey"
            columns: ["slot_id"]
            isOneToOne: false
            referencedRelation: "show_slots"
            referencedColumns: ["id"]
          },
        ]
      }
      show_slots: {
        Row: {
          created_at: string
          id: string
          kind: string
          name: string
          org_id: string
          show_id: string
          slot_count: number
          sort_order: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          name: string
          org_id: string
          show_id: string
          slot_count: number
          sort_order?: number | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          name?: string
          org_id?: string
          show_id?: string
          slot_count?: number
          sort_order?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "show_slots_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "show_slots_show_id_fkey"
            columns: ["show_id"]
            isOneToOne: false
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
        ]
      }
      shows: {
        Row: {
          airtable_program_key: string | null
          category: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          main_cast_slots: number | null
          org_id: string
          program: string | null
          sort_order: number | null
          status: Database["public"]["Enums"]["show_status"]
          sub_program: string | null
          understudy_slots: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          airtable_program_key?: string | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          main_cast_slots?: number | null
          org_id: string
          program?: string | null
          sort_order?: number | null
          status?: Database["public"]["Enums"]["show_status"]
          sub_program?: string | null
          understudy_slots?: number | null
          updated_at?: string
        }
        Update: {
          airtable_program_key?: string | null
          category?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          main_cast_slots?: number | null
          org_id?: string
          program?: string | null
          sort_order?: number | null
          status?: Database["public"]["Enums"]["show_status"]
          sub_program?: string | null
          understudy_slots?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shows_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      skills: {
        Row: {
          archived_at: string | null
          created_at: string
          id: string
          name: string
          org_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          id?: string
          name: string
          org_id: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          id?: string
          name?: string
          org_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "skills_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          metadata: NonNullable<Json>
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          metadata?: NonNullable<Json>
          reason?: string
        }
        Update: {
          created_at?: string
          email?: string
          metadata?: NonNullable<Json>
          reason?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      _anonymize_user_data: { Args: { p_user: string }; Returns: undefined }
      accept_invitation: { Args: { p_token: string }; Returns: Json }
      active_org_id: { Args: Record<PropertyKey, never>; Returns: string }
      add_platform_admin: { Args: { p_email: string }; Returns: string }
      add_run_of_show_column: {
        Args: { p_label: string; p_sheet: string }
        Returns: string
      }
      admin_anonymize_removed_user: {
        Args: { p_org: string; p_user: string }
        Returns: undefined
      }
      anonymize_user: { Args: { p_user: string }; Returns: undefined }
      app_setting_capability: { Args: { _key: string }; Returns: string }
      assert_hire_order_dates_available: {
        Args: { p_artist: string; p_dates: string[]; p_org: string }
        Returns: undefined
      }
      backfill_getrunning_dates_source: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      backfill_show_slots_from_legacy: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      bulk_import_artists: {
        Args: { p_org: string; p_rows: Json }
        Returns: Json
      }
      bulk_import_hire_orders: {
        Args: { p_import: Json; p_org: string; p_rows: Json }
        Returns: Json
      }
      can_edit_run_of_show: { Args: { p_org: string }; Returns: boolean }
      capability_default: { Args: { _capability: string }; Returns: boolean }
      category_of: { Args: { p_type: string }; Returns: string }
      claim_invitation_auth_exchange: {
        Args: { p_cooldown_seconds?: number; p_token: string }
        Returns: Json
      }
      claim_login_link_slot: {
        Args: { p_cooldown_seconds: number; p_email: string }
        Returns: boolean
      }
      claim_my_invitations: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      claim_public_link_slot: {
        Args: { p_bucket: string; p_limit: number; p_window_seconds: number }
        Returns: boolean
      }
      cleanup_sample_seats: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      clear_removed_member: {
        Args: { p_org: string; p_user: string }
        Returns: undefined
      }
      clear_run_of_show: { Args: { p_sheet: string }; Returns: number }
      compute_show_date_status: {
        Args: { p_show_date_id: string }
        Returns: undefined
      }
      copy_run_of_show: {
        Args: {
          p_replace?: boolean
          p_show_date: string
          p_source_sheet: string
        }
        Returns: string
      }
      copy_run_of_show_from_template: {
        Args: { p_replace?: boolean; p_show_date: string; p_template: string }
        Returns: string
      }
      create_hire_order_with_dates: {
        Args: {
          p_artist: string
          p_created_by: string
          p_data: Json
          p_fee_amount: number
          p_fee_currency: string
          p_order_no: string
          p_org: string
          p_show_date_ids: string[]
          p_terms_variant: string
        }
        Returns: string
      }
      create_main_cast: {
        Args: { p_artist_ids: string[]; p_name: string; p_org: string }
        Returns: string
      }
      cron_health_scan: {
        Args: Record<PropertyKey, never>
        Returns: {
          answered_at: string
          dispatched_at: string
          error_msg: string
          job_name: string
          request_id: number
          responded_at: string
          status_code: number
          timed_out: boolean
        }[]
      }
      delete_org: { Args: { p_org: string }; Returns: undefined }
      delete_org_airtable_key: { Args: { _org: string }; Returns: undefined }
      delete_run_of_show_segment: {
        Args: { p_segment: string }
        Returns: undefined
      }
      delete_run_of_show_template: {
        Args: { p_template: string }
        Returns: undefined
      }
      email_health_snapshot: {
        Args: { p_window_minutes?: number }
        Returns: Json
      }
      end_run_of_show_live: {
        Args: { p_expected_seq: number; p_sheet: string }
        Returns: Json
      }
      ensure_everyone_team: { Args: { p_org: string }; Returns: string }
      ensure_invitation_membership: {
        Args: { p_invitation: string; p_user: string }
        Returns: boolean
      }
      ensure_run_of_show_sheet: {
        Args: { p_lang?: string; p_show_date: string }
        Returns: string
      }
      expire_soft_bookings: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      export_my_data: { Args: Record<PropertyKey, never>; Returns: Json }
      extend_offer_expiry: {
        Args: { p_hours: number; p_show_date_id: string }
        Returns: number
      }
      get_column_descriptions: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_cron_health: {
        Args: Record<PropertyKey, never>
        Returns: {
          consecutive_failures: number
          job_name: string
          last_error: string
          last_ok_at: string
          last_run_at: string
          last_status_code: number
          recent_failures: Json
          schedule: string
          status: string
        }[]
      }
      get_cron_secret: { Args: Record<PropertyKey, never>; Returns: string }
      get_effective_booking_flow: { Args: { _org: string }; Returns: Json }
      get_email_health: { Args: { p_window_minutes?: number }; Returns: Json }
      get_health_daily: {
        Args: { p_days: number }
        Returns: {
          day: string
          failures: number
          fn: string
          p95_ms: number
          rejected: number
          runs: number
          unauthorized: number
          worst_status: number
        }[]
      }
      get_org_airtable_key: { Args: { _org: string }; Returns: string }
      get_org_airtable_key_status: {
        Args: { _org: string }
        Returns: {
          present: boolean
          updated_at: string
        }[]
      }
      get_org_setting: { Args: { _key: string; _org: string }; Returns: Json }
      get_run_of_show_version_state: {
        Args: { p_version: string }
        Returns: Json
      }
      get_user_id_by_email: { Args: { p_email: string }; Returns: string }
      has_org_role: {
        Args: {
          _org: string
          _role: Database["public"]["Enums"]["app_role"]
          _uid: string
        }
        Returns: boolean
      }
      import_sheet_dates: {
        Args: { p_org: string; p_rows: Json }
        Returns: Json
      }
      insert_run_of_show_row: {
        Args: {
          p_after_row: string
          p_duration_seconds?: number
          p_kind: string
          p_sheet: string
        }
        Returns: string
      }
      insert_run_of_show_segment: {
        Args: { p_after_row: string; p_segment: string; p_sheet: string }
        Returns: number
      }
      is_booked_on_show_date: {
        Args: { p_show_date: string; p_uid: string }
        Returns: boolean
      }
      is_capability_enabled: {
        Args: { _capability: string; _org: string }
        Returns: boolean
      }
      is_capability_locked: {
        Args: { _capability: string; _org: string }
        Returns: boolean
      }
      is_chat_participant: {
        Args: { _chat_id: string; _user_id: string }
        Returns: boolean
      }
      is_feature_enabled: {
        Args: { _feature: string; _org: string }
        Returns: boolean
      }
      is_org_member: { Args: { _org: string; _uid: string }; Returns: boolean }
      is_sample_org: { Args: { p_org: string }; Returns: boolean }
      is_super_admin: { Args: { _uid: string }; Returns: boolean }
      is_time_zone: { Args: { p: string }; Returns: boolean }
      leave_sample: { Args: Record<PropertyKey, never>; Returns: undefined }
      list_org_admin_names: { Args: { p_org: string }; Returns: string[] }
      list_org_members: {
        Args: { p_org: string }
        Returns: {
          display_name: string
          email: string
          last_sign_in_at: string
          roles: Database["public"]["Enums"]["app_role"][]
          user_id: string
        }[]
      }
      list_pending_invited_artists: {
        Args: { p_org: string }
        Returns: string[]
      }
      list_platform_admins: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          email: string
          user_id: string
        }[]
      }
      list_removed_members: {
        Args: { p_org: string }
        Returns: {
          deletable: boolean
          display_name: string
          email: string
          removed_at: string
          removed_by_name: string
          roles: Database["public"]["Enums"]["app_role"][]
          user_id: string
        }[]
      }
      list_run_of_show_templates: {
        Args: { p_org: string }
        Returns: {
          column_labels: string[]
          default_show_id: string
          description: string
          id: string
          name: string
          row_count: number
          total_seconds: number
          updated_at: string
          used_on: number
        }[]
      }
      list_run_of_show_versions: {
        Args: { p_sheet: string }
        Returns: {
          created_at: string
          created_by_name: string
          editor_names: string[]
          has_after: boolean
          id: string
          kind: string
          label: string
          last_edit_at: string
          meta: Json
          reason: string
          summary: Json
        }[]
      }
      mark_hire_order_seen: { Args: { p_order: string }; Returns: undefined }
      mark_invitation_resent: { Args: { p_id: string }; Returns: undefined }
      merge_cities: {
        Args: { p_losers: string[]; p_survivor: string }
        Returns: undefined
      }
      move_run_of_show_column: {
        Args: { p_dir: number; p_key: string; p_sheet: string }
        Returns: undefined
      }
      my_has_password: { Args: Record<PropertyKey, never>; Returns: boolean }
      open_sample: {
        Args: { p_from_org: string; p_lang: string }
        Returns: string
      }
      org_time_zone: { Args: { p_org: string }; Returns: string }
      pause_run_of_show_live: {
        Args: { p_expected_seq: number; p_sheet: string }
        Returns: Json
      }
      platform_link_artist: {
        Args: { p_artist_id: string; p_org: string; p_user: string }
        Returns: undefined
      }
      platform_onboarding_milestones: {
        Args: Record<PropertyKey, never>
        Returns: {
          admin_in_at: string
          booking_flow_enabled: boolean
          contracts_enabled: boolean
          first_ask_at: string
          first_catalog_at: string
          first_contract_at: string
          first_date_at: string
          first_login_at: string
          first_people_at: string
          first_yes_at: string
          name: string
          org_created_at: string
          org_id: string
          org_kind: string
          sample_opened_at: string
        }[]
      }
      platform_org_stats: {
        Args: Record<PropertyKey, never>
        Returns: {
          active_artist_count: number
          bookings_30d: number
          is_demo: boolean
          last_activity_at: string
          member_count: number
          name: string
          org_id: string
          org_kind: string
          slug: string
          status: string
        }[]
      }
      platform_remove_membership: {
        Args: { p_org: string; p_user: string }
        Returns: undefined
      }
      platform_set_membership: {
        Args: {
          p_action: string
          p_org: string
          p_role: Database["public"]["Enums"]["app_role"]
          p_user: string
        }
        Returns: undefined
      }
      provision_org: {
        Args: {
          p_admin_email: string
          p_name: string
          p_org_kind?: string
          p_role?: Database["public"]["Enums"]["app_role"]
          p_slug: string
        }
        Returns: Json
      }
      provision_sample_org: {
        Args: {
          p_artist_user_id: string
          p_features?: string[]
          p_kind: string
          p_lang: string
        }
        Returns: string
      }
      prune_email_log: { Args: Record<PropertyKey, never>; Returns: number }
      recompute_show_slot_derivations: {
        Args: { p_show_id: string }
        Returns: undefined
      }
      remove_org_member: {
        Args: { p_org: string; p_user: string }
        Returns: undefined
      }
      remove_platform_admin: { Args: { p_user_id: string }; Returns: undefined }
      remove_run_of_show_column: {
        Args: { p_key: string; p_sheet: string }
        Returns: undefined
      }
      rename_org: {
        Args: { p_name: string; p_org: string }
        Returns: undefined
      }
      rename_run_of_show_segment: {
        Args: { p_name: string; p_segment: string }
        Returns: undefined
      }
      renew_invitation_for_resend: { Args: { p_id: string }; Returns: string }
      reorder_run_of_show_rows: {
        Args: { p_row_ids: string[]; p_sheet: string }
        Returns: undefined
      }
      reseed_sample_org: { Args: { p_org: string }; Returns: undefined }
      reseed_sample_orgs: { Args: { p_force?: boolean }; Returns: number }
      resolve_show_assignments: {
        Args: {
          p_city_id: string
          p_org: string
          p_program: string
          p_sub_program: string
        }
        Returns: {
          producer_user_id: string
          specificity: number
        }[]
      }
      resolve_user_contacts: {
        Args: { p_user_ids: string[] }
        Returns: {
          display_name: string
          email: string
          user_id: string
        }[]
      }
      restore_org_member: {
        Args: { p_org: string; p_user: string }
        Returns: undefined
      }
      restore_run_of_show_version: {
        Args: { p_version: string }
        Returns: undefined
      }
      resume_run_of_show_live: {
        Args: { p_expected_seq: number; p_sheet: string }
        Returns: Json
      }
      revoke_invitation: { Args: { p_id: string }; Returns: undefined }
      revoke_run_of_show_share_links: {
        Args: { p_org: string }
        Returns: number
      }
      run_demo_cue: {
        Args: {
          p_actor?: string
          p_cue: string
          p_lang?: string
          p_org: string
        }
        Returns: Json
      }
      run_of_show_artist_names: {
        Args: { p_sheet: string }
        Returns: {
          artist_id: string
          name: string
        }[]
      }
      run_of_show_artists_allowed: { Args: { p_org: string }; Returns: boolean }
      run_of_show_builtin_columns_valid: {
        Args: { p_builtin: Json }
        Returns: boolean
      }
      run_of_show_cells_valid: { Args: { p_cells: Json }; Returns: boolean }
      run_of_show_checkpoint: {
        Args: { p_reason: string; p_sheet: string; p_source_sheet?: string }
        Returns: string
      }
      run_of_show_column_order_valid: {
        Args: { p_order: Json }
        Returns: boolean
      }
      run_of_show_columns_valid: { Args: { p_columns: Json }; Returns: boolean }
      run_of_show_copy_sources: {
        Args: { p_show_date: string }
        Returns: {
          date: string
          row_count: number
          sheet_id: string
          show_date_id: string
          status: string
          suggested: boolean
          venue: string
        }[]
      }
      run_of_show_editable_segment_org: {
        Args: { p_segment: string }
        Returns: string
      }
      run_of_show_editable_sheet_org: {
        Args: { p_sheet: string }
        Returns: string
      }
      run_of_show_editable_template_org: {
        Args: { p_template: string }
        Returns: string
      }
      run_of_show_effective_order: {
        Args: { p_column_order: Json; p_department_keys: string[] }
        Returns: string[]
      }
      run_of_show_has_visible_column: {
        Args: { p_builtin: Json; p_columns: Json }
        Returns: boolean
      }
      run_of_show_is_live: { Args: { p_sheet: string }; Returns: boolean }
      run_of_show_library_name: { Args: { p_name: string }; Returns: string }
      run_of_show_library_rows: {
        Args: { p_ids?: string[]; p_sheet: string }
        Returns: Json
      }
      run_of_show_library_seconds: { Args: { p_rows: Json }; Returns: number }
      run_of_show_link_columns_valid: {
        Args: { p_columns: Json }
        Returns: boolean
      }
      run_of_show_live_can_read: { Args: { p_org: string }; Returns: boolean }
      run_of_show_live_close_log: {
        Args: {
          p_at: string
          p_live: Omit<
            Database["public"]["Tables"]["run_of_show_live"]["Row"],
            Database["public"]["Tables"]["run_of_show_live"]["ComputedFields"]
          >
        }
        Returns: undefined
      }
      run_of_show_live_json: { Args: { p_sheet: string }; Returns: Json }
      run_of_show_live_lock: {
        Args: { p_sheet: string }
        Returns: {
          caller_user_id: string | null
          current_row_id: string | null
          current_started_at: string | null
          ended_at: string | null
          keep_times: boolean
          last_activity_at: string | null
          org_id: string
          paused_at: string | null
          paused_seconds: number
          planned_start_at: string | null
          run_id: string | null
          session: number | null
          sheet_id: string
          show_started_at: string | null
          state: string
          step_seq: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "run_of_show_live"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      run_of_show_live_lock_target: {
        Args: { p_row: string; p_sheet: string }
        Returns: boolean
      }
      run_of_show_live_neighbour: {
        Args: {
          p_current: string
          p_dir: string
          p_run: string
          p_sheet: string
        }
        Returns: string
      }
      run_of_show_live_open_log: {
        Args: { p_row: string; p_run: string; p_sheet: string }
        Returns: undefined
      }
      run_of_show_live_refusal: {
        Args: {
          p_check_caller: boolean
          p_expected_seq: number
          p_live: Omit<
            Database["public"]["Tables"]["run_of_show_live"]["Row"],
            Database["public"]["Tables"]["run_of_show_live"]["ComputedFields"]
          >
        }
        Returns: string
      }
      run_of_show_live_result: {
        Args: { p_ok: boolean; p_reason: string; p_sheet: string }
        Returns: Json
      }
      run_of_show_live_running: {
        Args: {
          p_live: Omit<
            Database["public"]["Tables"]["run_of_show_live"]["Row"],
            Database["public"]["Tables"]["run_of_show_live"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      run_of_show_live_state: { Args: { p_sheet: string }; Returns: Json }
      run_of_show_open_session: {
        Args: { p_sheet: string }
        Returns: undefined
      }
      run_of_show_resolve_snapshot: {
        Args: { p_org: string; p_snap: Json }
        Returns: Json
      }
      run_of_show_share_links_allowed: {
        Args: { p_org: string }
        Returns: boolean
      }
      run_of_show_share_token_hash: {
        Args: { p_token: string }
        Returns: string
      }
      run_of_show_sheet_summaries: {
        Args: { p_show_date_ids: string[] }
        Returns: {
          row_count: number
          show_date_id: string
          total_seconds: number
          untimed_count: number
        }[]
      }
      run_of_show_snapshot: { Args: { p_sheet: string }; Returns: Json }
      run_of_show_snapshot_diff: { Args: { a: Json; b: Json }; Returns: Json }
      run_of_show_template_dates: {
        Args: { p_template: string }
        Returns: {
          date: string
          show_date_id: string
          show_title: string
          venue: string
        }[]
      }
      run_of_show_venue_key: { Args: { p_venue: string }; Returns: string }
      run_of_show_version_target: { Args: { p_version: string }; Returns: Json }
      run_of_show_visible_link_keys: {
        Args: { p_builtin: Json; p_columns: Json }
        Returns: Json
      }
      run_of_show_write_point: {
        Args: {
          p_kind: string
          p_label: string
          p_meta: Json
          p_reason: string
          p_sheet: string
        }
        Returns: string
      }
      sample_available: {
        Args: { p_kind: string; p_lang: string }
        Returns: boolean
      }
      sample_info: {
        Args: { p_org: string }
        Returns: {
          artist_name: string
          artist_user_id: string
          kind: string
          lang: string
        }[]
      }
      sample_seed_version: { Args: Record<PropertyKey, never>; Returns: number }
      sample_stale_samples: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      sample_write_allowed: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      save_run_of_show_segment: {
        Args: { p_name: string; p_row_ids: string[]; p_sheet: string }
        Returns: string
      }
      save_run_of_show_template: {
        Args: {
          p_default_for_show?: boolean
          p_description?: string
          p_name: string
          p_sheet: string
        }
        Returns: string
      }
      save_run_of_show_version: {
        Args: { p_label: string; p_sheet: string }
        Returns: string
      }
      seed_demo_org: {
        Args: {
          p_actor?: string
          p_lang?: string
          p_org: string
          p_volume?: string
        }
        Returns: undefined
      }
      seed_demo_run_of_show: {
        Args: { p_actor?: string; p_lang?: string; p_org: string }
        Returns: undefined
      }
      seed_org_starter_catalog: { Args: { _org: string }; Returns: undefined }
      seed_staffing_sample: {
        Args: { p_lang?: string; p_org: string }
        Returns: undefined
      }
      set_everyone_manual: { Args: { p_org: string }; Returns: undefined }
      set_org_airtable_key: {
        Args: { _key: string; _org: string }
        Returns: undefined
      }
      set_org_kind: {
        Args: { p_kind: string; p_org: string }
        Returns: undefined
      }
      set_org_member_role: {
        Args: {
          p_action: string
          p_org: string
          p_role: Database["public"]["Enums"]["app_role"]
          p_user: string
        }
        Returns: undefined
      }
      set_org_time_zone: {
        Args: { p_org: string; p_zone: string }
        Returns: undefined
      }
      set_run_of_show_cell: {
        Args: { p_key: string; p_row: string; p_value: string }
        Returns: undefined
      }
      set_run_of_show_columns: {
        Args: { p_columns: Json; p_sheet: string }
        Returns: undefined
      }
      set_run_of_show_live_notes_column: {
        Args: { p_key: string; p_sheet: string }
        Returns: undefined
      }
      set_run_of_show_row_artists: {
        Args: { p_artist_ids: string[]; p_row: string }
        Returns: undefined
      }
      set_run_of_show_row_duration: {
        Args: { p_duration_seconds: number; p_row: string }
        Returns: undefined
      }
      set_run_of_show_row_kind: {
        Args: { p_duration_seconds: number; p_kind: string; p_row: string }
        Returns: undefined
      }
      set_run_of_show_row_timed: {
        Args: { p_row: string; p_timed: boolean }
        Returns: undefined
      }
      set_run_of_show_template_default: {
        Args: { p_show: string; p_template: string }
        Returns: undefined
      }
      should_notify: {
        Args: { p_category: string; p_channel: string; p_user: string }
        Returns: boolean
      }
      show_date_time_zone: { Args: { p_show_date: string }; Returns: string }
      skill_catalog: {
        Args: { p_org: string }
        Returns: {
          archived_at: string
          artist_count: number
          id: string
          name: string
          required_by_count: number
          required_by_date_count: number
        }[]
      }
      sole_admin_orgs: {
        Args: { p_user: string }
        Returns: {
          org_id: string
          org_name: string
        }[]
      }
      start_run_of_show_live: {
        Args: { p_keep_times: boolean; p_session: number; p_sheet: string }
        Returns: Json
      }
      step_run_of_show_live: {
        Args: { p_dir: string; p_expected_seq: number; p_sheet: string }
        Returns: Json
      }
      take_over_run_of_show_live: {
        Args: { p_expected_seq: number; p_sheet: string }
        Returns: Json
      }
      update_run_of_show_builtin_column: {
        Args: { p_key: string; p_patch: Json; p_sheet: string }
        Returns: undefined
      }
      update_run_of_show_column: {
        Args: { p_key: string; p_patch: Json; p_sheet: string }
        Returns: undefined
      }
      update_run_of_show_template: {
        Args: { p_description?: string; p_name: string; p_template: string }
        Returns: undefined
      }
      upsert_health_daily: { Args: { p_rows: Json }; Returns: number }
      user_time_zone: {
        Args: { p_org: string; p_user: string }
        Returns: string
      }
      wipe_demo_org: { Args: { p_org: string }; Returns: undefined }
    }
    Enums: {
      app_role: "admin" | "producer" | "artist"
      artist_status: "active" | "inactive" | "on_leave"
      availability_status: "available" | "unavailable" | "tentative"
      booking_status: "suggested" | "soft_booked" | "confirmed" | "cancelled"
      hire_order_status: "draft" | "ready" | "issued" | "countersigned" | "void"
      show_date_status:
        | "open"
        | "partially_filled"
        | "fully_filled"
        | "cancelled"
      show_status: "active" | "archived" | "draft"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      app_role: ["admin", "producer", "artist"],
      artist_status: ["active", "inactive", "on_leave"],
      availability_status: ["available", "unavailable", "tentative"],
      booking_status: ["suggested", "soft_booked", "confirmed", "cancelled"],
      hire_order_status: ["draft", "ready", "issued", "countersigned", "void"],
      show_date_status: [
        "open",
        "partially_filled",
        "fully_filled",
        "cancelled",
      ],
      show_status: ["active", "archived", "draft"],
    },
  },
} as const

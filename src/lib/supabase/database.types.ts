export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      activities: {
        Row: {
          athlete_id: string;
          avg_cadence: number | null;
          avg_hr: number | null;
          avg_power: number | null;
          avg_speed_mps: number | null;
          connection_id: string | null;
          created_at: string;
          device_name: string | null;
          distance_m: number | null;
          duplicate_of: string | null;
          elapsed_s: number | null;
          elevation_gain_m: number | null;
          expires_at: string | null;
          external_id: string;
          fetched_at: string;
          group_key: string | null;
          id: string;
          local_date: string;
          local_start_time: string | null;
          manual: boolean | null;
          max_hr: number | null;
          max_power: number | null;
          moving_s: number | null;
          name: string | null;
          source: string;
          source_load: number | null;
          sport: string;
          sport_detail: string | null;
          start_time: string;
          timezone: string | null;
          trainer: boolean | null;
          updated_at: string;
          weighted_power: number | null;
        };
        ComputedFields: never;
        Insert: {
          athlete_id?: string;
          avg_cadence?: number | null;
          avg_hr?: number | null;
          avg_power?: number | null;
          avg_speed_mps?: number | null;
          connection_id?: string | null;
          created_at?: string;
          device_name?: string | null;
          distance_m?: number | null;
          duplicate_of?: string | null;
          elapsed_s?: number | null;
          elevation_gain_m?: number | null;
          expires_at?: string | null;
          external_id: string;
          fetched_at?: string;
          group_key?: string | null;
          id?: string;
          local_date: string;
          local_start_time?: string | null;
          manual?: boolean | null;
          max_hr?: number | null;
          max_power?: number | null;
          moving_s?: number | null;
          name?: string | null;
          source: string;
          source_load?: number | null;
          sport: string;
          sport_detail?: string | null;
          start_time: string;
          timezone?: string | null;
          trainer?: boolean | null;
          updated_at?: string;
          weighted_power?: number | null;
        };
        Update: {
          athlete_id?: string;
          avg_cadence?: number | null;
          avg_hr?: number | null;
          avg_power?: number | null;
          avg_speed_mps?: number | null;
          connection_id?: string | null;
          created_at?: string;
          device_name?: string | null;
          distance_m?: number | null;
          duplicate_of?: string | null;
          elapsed_s?: number | null;
          elevation_gain_m?: number | null;
          expires_at?: string | null;
          external_id?: string;
          fetched_at?: string;
          group_key?: string | null;
          id?: string;
          local_date?: string;
          local_start_time?: string | null;
          manual?: boolean | null;
          max_hr?: number | null;
          max_power?: number | null;
          moving_s?: number | null;
          name?: string | null;
          source?: string;
          source_load?: number | null;
          sport?: string;
          sport_detail?: string | null;
          start_time?: string;
          timezone?: string | null;
          trainer?: boolean | null;
          updated_at?: string;
          weighted_power?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "activities_athlete_id_fkey";
            columns: ["athlete_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "activities_connection_id_fkey";
            columns: ["connection_id"];
            isOneToOne: false;
            referencedRelation: "external_connections";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "activities_duplicate_of_fkey";
            columns: ["duplicate_of"];
            isOneToOne: false;
            referencedRelation: "activities";
            referencedColumns: ["id"];
          },
        ];
      };
      activity_streams: {
        Row: {
          activity_id: string;
          bests: NonNullable<Json>;
          created_at: string;
          laps: NonNullable<Json>;
          laps_origin: string | null;
          metrics: NonNullable<Json>;
          sample_s: number;
          series: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          activity_id: string;
          bests?: NonNullable<Json>;
          created_at?: string;
          laps?: NonNullable<Json>;
          laps_origin?: string | null;
          metrics?: NonNullable<Json>;
          sample_s: number;
          series: NonNullable<Json>;
        };
        Update: {
          activity_id?: string;
          bests?: NonNullable<Json>;
          created_at?: string;
          laps?: NonNullable<Json>;
          laps_origin?: string | null;
          metrics?: NonNullable<Json>;
          sample_s?: number;
          series?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: "activity_streams_activity_id_fkey";
            columns: ["activity_id"];
            isOneToOne: true;
            referencedRelation: "activities";
            referencedColumns: ["id"];
          },
        ];
      };
      admin_users: {
        Row: {
          created_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      athlete_events: {
        Row: {
          athlete_id: string;
          created_at: string;
          created_by: string | null;
          distance_label: string | null;
          event_date: string;
          id: string;
          location: string | null;
          name: string;
          notes: string | null;
          priority: string;
          sport: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          athlete_id: string;
          created_at?: string;
          created_by?: string | null;
          distance_label?: string | null;
          event_date: string;
          id?: string;
          location?: string | null;
          name: string;
          notes?: string | null;
          priority?: string;
          sport?: string;
          updated_at?: string;
        };
        Update: {
          athlete_id?: string;
          created_at?: string;
          created_by?: string | null;
          distance_label?: string | null;
          event_date?: string;
          id?: string;
          location?: string | null;
          name?: string;
          notes?: string | null;
          priority?: string;
          sport?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "athlete_events_athlete_id_fkey";
            columns: ["athlete_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "athlete_events_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      athlete_profiles: {
        Row: {
          created_at: string;
          experience_level: string | null;
          main_goal: string | null;
          notes: string | null;
          updated_at: string;
          user_id: string;
          weekly_hours_target: number | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          experience_level?: string | null;
          main_goal?: string | null;
          notes?: string | null;
          updated_at?: string;
          user_id: string;
          weekly_hours_target?: number | null;
        };
        Update: {
          created_at?: string;
          experience_level?: string | null;
          main_goal?: string | null;
          notes?: string | null;
          updated_at?: string;
          user_id?: string;
          weekly_hours_target?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "athlete_profiles_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      athlete_thresholds: {
        Row: {
          athlete_id: string;
          created_at: string;
          created_by: string | null;
          effective_from: string;
          id: string;
          metric: string;
          notes: string | null;
          source: string;
          sport: string;
          updated_at: string;
          value: number;
        };
        ComputedFields: never;
        Insert: {
          athlete_id: string;
          created_at?: string;
          created_by?: string | null;
          effective_from: string;
          id?: string;
          metric: string;
          notes?: string | null;
          source?: string;
          sport: string;
          updated_at?: string;
          value: number;
        };
        Update: {
          athlete_id?: string;
          created_at?: string;
          created_by?: string | null;
          effective_from?: string;
          id?: string;
          metric?: string;
          notes?: string | null;
          source?: string;
          sport?: string;
          updated_at?: string;
          value?: number;
        };
        Relationships: [
          {
            foreignKeyName: "athlete_thresholds_athlete_id_fkey";
            columns: ["athlete_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "athlete_thresholds_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      audit_logs: {
        Row: {
          action: string;
          actor_id: string | null;
          athlete_id: string | null;
          changes: NonNullable<Json>;
          entity_id: string;
          entity_type: string;
          id: number;
          occurred_at: string;
          visibility: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          athlete_id?: string | null;
          changes?: NonNullable<Json>;
          entity_id: string;
          entity_type: string;
          id?: never;
          occurred_at?: string;
          visibility?: string;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          athlete_id?: string | null;
          changes?: NonNullable<Json>;
          entity_id?: string;
          entity_type?: string;
          id?: never;
          occurred_at?: string;
          visibility?: string;
        };
        Relationships: [];
      };
      auto_plan_sessions: {
        Row: {
          created_at: string;
          digest: string;
          expected_rpe: number | null;
          plan_id: string;
          planned_minutes: number | null;
          scheduled_date: string;
          session_id: string | null;
          slot: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          digest: string;
          expected_rpe?: number | null;
          plan_id: string;
          planned_minutes?: number | null;
          scheduled_date: string;
          session_id?: string | null;
          slot: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          digest?: string;
          expected_rpe?: number | null;
          plan_id?: string;
          planned_minutes?: number | null;
          scheduled_date?: string;
          session_id?: string | null;
          slot?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "auto_plan_sessions_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "auto_plans";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "auto_plan_sessions_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "planned_sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      auto_plans: {
        Row: {
          athlete_id: string;
          created_at: string;
          event_id: string | null;
          id: string;
          inputs_digest: string | null;
          params: NonNullable<Json>;
          race_date: string;
          start_date: string;
          status: string;
          stopped_at: string | null;
          synced_at: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          athlete_id: string;
          created_at?: string;
          event_id?: string | null;
          id?: string;
          inputs_digest?: string | null;
          params: NonNullable<Json>;
          race_date: string;
          start_date: string;
          status?: string;
          stopped_at?: string | null;
          synced_at?: string | null;
          updated_at?: string;
        };
        Update: {
          athlete_id?: string;
          created_at?: string;
          event_id?: string | null;
          id?: string;
          inputs_digest?: string | null;
          params?: NonNullable<Json>;
          race_date?: string;
          start_date?: string;
          status?: string;
          stopped_at?: string | null;
          synced_at?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "auto_plans_athlete_id_fkey";
            columns: ["athlete_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "auto_plans_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "athlete_events";
            referencedColumns: ["id"];
          },
        ];
      };
      calendar_feeds: {
        Row: {
          athlete_id: string;
          created_at: string;
          last_read_at: string | null;
          token_hash: string;
        };
        ComputedFields: never;
        Insert: {
          athlete_id: string;
          created_at?: string;
          last_read_at?: string | null;
          token_hash: string;
        };
        Update: {
          athlete_id?: string;
          created_at?: string;
          last_read_at?: string | null;
          token_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: "calendar_feeds_athlete_id_fkey";
            columns: ["athlete_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      calendar_notes: {
        Row: {
          athlete_id: string;
          created_at: string;
          created_by: string | null;
          end_date: string;
          id: string;
          kind: string;
          note: string | null;
          start_date: string;
          title: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          athlete_id: string;
          created_at?: string;
          created_by?: string | null;
          end_date: string;
          id?: string;
          kind: string;
          note?: string | null;
          start_date: string;
          title?: string | null;
          updated_at?: string;
        };
        Update: {
          athlete_id?: string;
          created_at?: string;
          created_by?: string | null;
          end_date?: string;
          id?: string;
          kind?: string;
          note?: string | null;
          start_date?: string;
          title?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "calendar_notes_athlete_id_fkey";
            columns: ["athlete_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "calendar_notes_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      coach_athlete_links: {
        Row: {
          athlete_id: string;
          can_edit_plan: boolean;
          can_view_activities: boolean;
          coach_id: string;
          created_at: string;
          id: string;
          revoked_at: string | null;
          revoked_by: string | null;
          share_strava: boolean;
          status: string;
          strava_shared_at: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          athlete_id: string;
          can_edit_plan?: boolean;
          can_view_activities?: boolean;
          coach_id: string;
          created_at?: string;
          id?: string;
          revoked_at?: string | null;
          revoked_by?: string | null;
          share_strava?: boolean;
          status?: string;
          strava_shared_at?: string | null;
          updated_at?: string;
        };
        Update: {
          athlete_id?: string;
          can_edit_plan?: boolean;
          can_view_activities?: boolean;
          coach_id?: string;
          created_at?: string;
          id?: string;
          revoked_at?: string | null;
          revoked_by?: string | null;
          share_strava?: boolean;
          status?: string;
          strava_shared_at?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "coach_athlete_links_athlete_id_fkey";
            columns: ["athlete_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "coach_athlete_links_coach_id_fkey";
            columns: ["coach_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "coach_athlete_links_revoked_by_fkey";
            columns: ["revoked_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      device_workouts: {
        Row: {
          athlete_id: string;
          connection_id: string;
          content_hash: string | null;
          created_at: string;
          external_id: string;
          id: string;
          issues: NonNullable<Json>;
          last_error: string | null;
          provider: string;
          remote_id: string | null;
          scheduled_date: string | null;
          segment_index: number;
          sent_at: string | null;
          session_id: string | null;
          session_version: number | null;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          athlete_id: string;
          connection_id: string;
          content_hash?: string | null;
          created_at?: string;
          external_id: string;
          id?: string;
          issues?: NonNullable<Json>;
          last_error?: string | null;
          provider: string;
          remote_id?: string | null;
          scheduled_date?: string | null;
          segment_index: number;
          sent_at?: string | null;
          session_id?: string | null;
          session_version?: number | null;
          status: string;
          updated_at?: string;
        };
        Update: {
          athlete_id?: string;
          connection_id?: string;
          content_hash?: string | null;
          created_at?: string;
          external_id?: string;
          id?: string;
          issues?: NonNullable<Json>;
          last_error?: string | null;
          provider?: string;
          remote_id?: string | null;
          scheduled_date?: string | null;
          segment_index?: number;
          sent_at?: string | null;
          session_id?: string | null;
          session_version?: number | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "device_workouts_athlete_id_fkey";
            columns: ["athlete_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "device_workouts_connection_id_fkey";
            columns: ["connection_id"];
            isOneToOne: false;
            referencedRelation: "external_connections";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "device_workouts_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "planned_sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      external_connections: {
        Row: {
          activities_skipped: number;
          activities_synced_at: string | null;
          athlete_id: string;
          connected_at: string;
          external_athlete_id: string;
          history_from: string | null;
          id: string;
          last_error: string | null;
          last_error_at: string | null;
          last_sync_at: string | null;
          provider: string;
          scopes: string[];
          status: string;
          sync_lease_until: string | null;
          updated_at: string;
          wellness_from: string | null;
        };
        ComputedFields: never;
        Insert: {
          activities_skipped?: number;
          activities_synced_at?: string | null;
          athlete_id: string;
          connected_at?: string;
          external_athlete_id: string;
          history_from?: string | null;
          id?: string;
          last_error?: string | null;
          last_error_at?: string | null;
          last_sync_at?: string | null;
          provider: string;
          scopes?: string[];
          status?: string;
          sync_lease_until?: string | null;
          updated_at?: string;
          wellness_from?: string | null;
        };
        Update: {
          activities_skipped?: number;
          activities_synced_at?: string | null;
          athlete_id?: string;
          connected_at?: string;
          external_athlete_id?: string;
          history_from?: string | null;
          id?: string;
          last_error?: string | null;
          last_error_at?: string | null;
          last_sync_at?: string | null;
          provider?: string;
          scopes?: string[];
          status?: string;
          sync_lease_until?: string | null;
          updated_at?: string;
          wellness_from?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "external_connections_athlete_id_fkey";
            columns: ["athlete_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      invitations: {
        Row: {
          accepted_at: string | null;
          accepted_by: string | null;
          coach_id: string;
          created_at: string;
          email: string | null;
          expires_at: string;
          id: string;
          revoked_at: string | null;
          token_hash: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          coach_id: string;
          created_at?: string;
          email?: string | null;
          expires_at: string;
          id?: string;
          revoked_at?: string | null;
          token_hash: string;
        };
        Update: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          coach_id?: string;
          created_at?: string;
          email?: string | null;
          expires_at?: string;
          id?: string;
          revoked_at?: string | null;
          token_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: "invitations_accepted_by_fkey";
            columns: ["accepted_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invitations_coach_id_fkey";
            columns: ["coach_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      notification_preferences: {
        Row: {
          disabled_kinds: string[];
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          disabled_kinds?: string[];
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          disabled_kinds?: string[];
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notification_preferences_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      notifications: {
        Row: {
          actor_id: string | null;
          athlete_id: string | null;
          created_at: string;
          id: string;
          kind: string;
          payload: NonNullable<Json>;
          read_at: string | null;
          recipient_id: string;
          session_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          athlete_id?: string | null;
          created_at?: string;
          id?: string;
          kind: string;
          payload?: NonNullable<Json>;
          read_at?: string | null;
          recipient_id: string;
          session_id?: string | null;
        };
        Update: {
          actor_id?: string | null;
          athlete_id?: string | null;
          created_at?: string;
          id?: string;
          kind?: string;
          payload?: NonNullable<Json>;
          read_at?: string | null;
          recipient_id?: string;
          session_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "notifications_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_athlete_id_fkey";
            columns: ["athlete_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_recipient_id_fkey";
            columns: ["recipient_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "planned_sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      oauth_tokens: {
        Row: {
          access_token: string;
          connection_id: string;
          expires_at: string;
          refresh_token: string;
          revision: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          access_token: string;
          connection_id: string;
          expires_at: string;
          refresh_token: string;
          revision?: number;
          updated_at?: string;
        };
        Update: {
          access_token?: string;
          connection_id?: string;
          expires_at?: string;
          refresh_token?: string;
          revision?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "oauth_tokens_connection_id_fkey";
            columns: ["connection_id"];
            isOneToOne: true;
            referencedRelation: "external_connections";
            referencedColumns: ["id"];
          },
        ];
      };
      planned_session_drafts: {
        Row: {
          athlete_id: string;
          base: NonNullable<Json>;
          created_at: string;
          payload: NonNullable<Json>;
          session_id: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          athlete_id: string;
          base: NonNullable<Json>;
          created_at?: string;
          payload: NonNullable<Json>;
          session_id: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          athlete_id?: string;
          base?: NonNullable<Json>;
          created_at?: string;
          payload?: NonNullable<Json>;
          session_id?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "planned_session_drafts_athlete_id_fkey";
            columns: ["athlete_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "planned_session_drafts_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: true;
            referencedRelation: "planned_sessions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "planned_session_drafts_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      planned_sessions: {
        Row: {
          athlete_id: string;
          content: NonNullable<Json>;
          created_at: string;
          created_by: string | null;
          description: string | null;
          external_id: string | null;
          external_updated_at: string | null;
          id: string;
          import_notes: string[] | null;
          nutrition_notes: string | null;
          objective: string | null;
          planned_distance_m: number | null;
          planned_duration_s: number | null;
          published_at: string | null;
          scheduled_date: string;
          source: string;
          sport: string;
          start_time: string | null;
          state: string;
          template_id: string | null;
          title: string;
          updated_at: string;
          updated_by: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          athlete_id: string;
          content: NonNullable<Json>;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          external_id?: string | null;
          external_updated_at?: string | null;
          id?: string;
          import_notes?: string[] | null;
          nutrition_notes?: string | null;
          objective?: string | null;
          planned_distance_m?: number | null;
          planned_duration_s?: number | null;
          published_at?: string | null;
          scheduled_date: string;
          source?: string;
          sport: string;
          start_time?: string | null;
          state?: string;
          template_id?: string | null;
          title: string;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Update: {
          athlete_id?: string;
          content?: NonNullable<Json>;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          external_id?: string | null;
          external_updated_at?: string | null;
          id?: string;
          import_notes?: string[] | null;
          nutrition_notes?: string | null;
          objective?: string | null;
          planned_distance_m?: number | null;
          planned_duration_s?: number | null;
          published_at?: string | null;
          scheduled_date?: string;
          source?: string;
          sport?: string;
          start_time?: string | null;
          state?: string;
          template_id?: string | null;
          title?: string;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "planned_sessions_athlete_id_fkey";
            columns: ["athlete_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "planned_sessions_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "planned_sessions_template_id_fkey";
            columns: ["template_id"];
            isOneToOne: false;
            referencedRelation: "workout_templates";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "planned_sessions_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          display_name: string;
          id: string;
          is_coach: boolean;
          timezone: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          display_name: string;
          id: string;
          is_coach?: boolean;
          timezone?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          display_name?: string;
          id?: string;
          is_coach?: boolean;
          timezone?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      provider_state: {
        Row: {
          blocked_until: string | null;
          provider: string;
          rate_limit: Json | null;
          rate_observed_at: string | null;
          subscription_callback: string | null;
          subscription_id: number | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          blocked_until?: string | null;
          provider: string;
          rate_limit?: Json | null;
          rate_observed_at?: string | null;
          subscription_callback?: string | null;
          subscription_id?: number | null;
          updated_at?: string;
        };
        Update: {
          blocked_until?: string | null;
          provider?: string;
          rate_limit?: Json | null;
          rate_observed_at?: string | null;
          subscription_callback?: string | null;
          subscription_id?: number | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      session_activity_matches: {
        Row: {
          activity_id: string;
          athlete_id: string;
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          id: string;
          score: number | null;
          score_details: Json | null;
          session_id: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          activity_id: string;
          athlete_id: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          id?: string;
          score?: number | null;
          score_details?: Json | null;
          session_id: string;
          status: string;
          updated_at?: string;
        };
        Update: {
          activity_id?: string;
          athlete_id?: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          id?: string;
          score?: number | null;
          score_details?: Json | null;
          session_id?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "session_activity_matches_activity_id_fkey";
            columns: ["activity_id"];
            isOneToOne: false;
            referencedRelation: "activities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "session_activity_matches_athlete_id_fkey";
            columns: ["athlete_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "session_activity_matches_decided_by_fkey";
            columns: ["decided_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "session_activity_matches_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "planned_sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      session_comments: {
        Row: {
          athlete_id: string;
          author_id: string;
          body: string;
          created_at: string;
          edited_at: string | null;
          id: string;
          session_id: string;
          visibility: string;
        };
        ComputedFields: never;
        Insert: {
          athlete_id: string;
          author_id?: string;
          body: string;
          created_at?: string;
          edited_at?: string | null;
          id?: string;
          session_id: string;
          visibility?: string;
        };
        Update: {
          athlete_id?: string;
          author_id?: string;
          body?: string;
          created_at?: string;
          edited_at?: string | null;
          id?: string;
          session_id?: string;
          visibility?: string;
        };
        Relationships: [
          {
            foreignKeyName: "session_comments_athlete_id_fkey";
            columns: ["athlete_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "session_comments_author_id_fkey";
            columns: ["author_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "session_comments_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "planned_sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      session_completions: {
        Row: {
          athlete_id: string;
          created_at: string;
          note: string | null;
          rpe: number | null;
          session_id: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          athlete_id: string;
          created_at?: string;
          note?: string | null;
          rpe?: number | null;
          session_id: string;
          status: string;
          updated_at?: string;
        };
        Update: {
          athlete_id?: string;
          created_at?: string;
          note?: string | null;
          rpe?: number | null;
          session_id?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "session_completions_athlete_id_fkey";
            columns: ["athlete_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "session_completions_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: true;
            referencedRelation: "planned_sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      sync_jobs: {
        Row: {
          athlete_id: string | null;
          attempts: number;
          created_at: string;
          dedupe_key: string | null;
          finished_at: string | null;
          id: number;
          kind: string;
          last_error: string | null;
          locked_at: string | null;
          max_attempts: number;
          payload: NonNullable<Json>;
          run_after: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          athlete_id?: string | null;
          attempts?: number;
          created_at?: string;
          dedupe_key?: string | null;
          finished_at?: string | null;
          id?: never;
          kind: string;
          last_error?: string | null;
          locked_at?: string | null;
          max_attempts?: number;
          payload?: NonNullable<Json>;
          run_after?: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          athlete_id?: string | null;
          attempts?: number;
          created_at?: string;
          dedupe_key?: string | null;
          finished_at?: string | null;
          id?: never;
          kind?: string;
          last_error?: string | null;
          locked_at?: string | null;
          max_attempts?: number;
          payload?: NonNullable<Json>;
          run_after?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sync_jobs_athlete_id_fkey";
            columns: ["athlete_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      sync_logs: {
        Row: {
          athlete_id: string | null;
          created_at: string;
          event: string;
          id: number;
          job_id: number | null;
          level: string;
          message: string | null;
          provider: string | null;
        };
        ComputedFields: never;
        Insert: {
          athlete_id?: string | null;
          created_at?: string;
          event: string;
          id?: never;
          job_id?: number | null;
          level: string;
          message?: string | null;
          provider?: string | null;
        };
        Update: {
          athlete_id?: string | null;
          created_at?: string;
          event?: string;
          id?: never;
          job_id?: number | null;
          level?: string;
          message?: string | null;
          provider?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sync_logs_athlete_id_fkey";
            columns: ["athlete_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sync_logs_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "sync_jobs";
            referencedColumns: ["id"];
          },
        ];
      };
      training_plan_sessions: {
        Row: {
          content: NonNullable<Json>;
          created_at: string;
          day_offset: number;
          description: string | null;
          id: string;
          nutrition_notes: string | null;
          objective: string | null;
          plan_id: string;
          planned_distance_m: number | null;
          planned_duration_s: number | null;
          position: number;
          sport: string;
          start_time: string | null;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          content: NonNullable<Json>;
          created_at?: string;
          day_offset: number;
          description?: string | null;
          id?: string;
          nutrition_notes?: string | null;
          objective?: string | null;
          plan_id: string;
          planned_distance_m?: number | null;
          planned_duration_s?: number | null;
          position?: number;
          sport: string;
          start_time?: string | null;
          title: string;
        };
        Update: {
          content?: NonNullable<Json>;
          created_at?: string;
          day_offset?: number;
          description?: string | null;
          id?: string;
          nutrition_notes?: string | null;
          objective?: string | null;
          plan_id?: string;
          planned_distance_m?: number | null;
          planned_duration_s?: number | null;
          position?: number;
          sport?: string;
          start_time?: string | null;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "training_plan_sessions_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "training_plans";
            referencedColumns: ["id"];
          },
        ];
      };
      training_plans: {
        Row: {
          created_at: string;
          description: string | null;
          id: string;
          name: string;
          owner_id: string;
          updated_at: string;
          weeks: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          description?: string | null;
          id?: string;
          name: string;
          owner_id?: string;
          updated_at?: string;
          weeks: number;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          id?: string;
          name?: string;
          owner_id?: string;
          updated_at?: string;
          weeks?: number;
        };
        Relationships: [
          {
            foreignKeyName: "training_plans_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      watch_devices: {
        Row: {
          athlete_id: string;
          connected_at: string | null;
          created_at: string;
          device_name: string;
          id: string;
          last_seen_at: string | null;
          revoked_at: string | null;
          token_hash: string | null;
        };
        ComputedFields: never;
        Insert: {
          athlete_id: string;
          connected_at?: string | null;
          created_at?: string;
          device_name: string;
          id?: string;
          last_seen_at?: string | null;
          revoked_at?: string | null;
          token_hash?: string | null;
        };
        Update: {
          athlete_id?: string;
          connected_at?: string | null;
          created_at?: string;
          device_name?: string;
          id?: string;
          last_seen_at?: string | null;
          revoked_at?: string | null;
          token_hash?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "watch_devices_athlete_id_fkey";
            columns: ["athlete_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      watch_pairings: {
        Row: {
          athlete_id: string | null;
          claimed_at: string | null;
          confirmed_at: string | null;
          created_at: string;
          device_code_hash: string;
          device_id: string | null;
          device_name: string;
          expires_at: string;
          id: string;
          user_code: string;
        };
        ComputedFields: never;
        Insert: {
          athlete_id?: string | null;
          claimed_at?: string | null;
          confirmed_at?: string | null;
          created_at?: string;
          device_code_hash: string;
          device_id?: string | null;
          device_name: string;
          expires_at: string;
          id?: string;
          user_code: string;
        };
        Update: {
          athlete_id?: string | null;
          claimed_at?: string | null;
          confirmed_at?: string | null;
          created_at?: string;
          device_code_hash?: string;
          device_id?: string | null;
          device_name?: string;
          expires_at?: string;
          id?: string;
          user_code?: string;
        };
        Relationships: [
          {
            foreignKeyName: "watch_pairings_athlete_id_fkey";
            columns: ["athlete_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "watch_pairings_device_id_fkey";
            columns: ["device_id"];
            isOneToOne: false;
            referencedRelation: "watch_devices";
            referencedColumns: ["id"];
          },
        ];
      };
      wellness_entries: {
        Row: {
          athlete_id: string;
          created_at: string;
          entry_date: string;
          fatigue: number | null;
          hrv_ms: number | null;
          motivation: number | null;
          note: string | null;
          resting_hr: number | null;
          sleep_hours: number | null;
          sleep_quality: number | null;
          soreness: number | null;
          stress: number | null;
          updated_at: string;
          weight_kg: number | null;
        };
        ComputedFields: never;
        Insert: {
          athlete_id?: string;
          created_at?: string;
          entry_date: string;
          fatigue?: number | null;
          hrv_ms?: number | null;
          motivation?: number | null;
          note?: string | null;
          resting_hr?: number | null;
          sleep_hours?: number | null;
          sleep_quality?: number | null;
          soreness?: number | null;
          stress?: number | null;
          updated_at?: string;
          weight_kg?: number | null;
        };
        Update: {
          athlete_id?: string;
          created_at?: string;
          entry_date?: string;
          fatigue?: number | null;
          hrv_ms?: number | null;
          motivation?: number | null;
          note?: string | null;
          resting_hr?: number | null;
          sleep_hours?: number | null;
          sleep_quality?: number | null;
          soreness?: number | null;
          stress?: number | null;
          updated_at?: string;
          weight_kg?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "wellness_entries_athlete_id_fkey";
            columns: ["athlete_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      workout_exports: {
        Row: {
          athlete_id: string;
          byte_size: number | null;
          created_at: string;
          error: string | null;
          file_name: string | null;
          format: string;
          id: string;
          issues: NonNullable<Json>;
          provider: string;
          requested_by: string | null;
          segment_index: number;
          session_id: string;
          session_version: number;
          sha256: string | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          athlete_id: string;
          byte_size?: number | null;
          created_at?: string;
          error?: string | null;
          file_name?: string | null;
          format: string;
          id?: string;
          issues?: NonNullable<Json>;
          provider: string;
          requested_by?: string | null;
          segment_index?: number;
          session_id: string;
          session_version: number;
          sha256?: string | null;
          status: string;
        };
        Update: {
          athlete_id?: string;
          byte_size?: number | null;
          created_at?: string;
          error?: string | null;
          file_name?: string | null;
          format?: string;
          id?: string;
          issues?: NonNullable<Json>;
          provider?: string;
          requested_by?: string | null;
          segment_index?: number;
          session_id?: string;
          session_version?: number;
          sha256?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workout_exports_athlete_id_fkey";
            columns: ["athlete_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workout_exports_requested_by_fkey";
            columns: ["requested_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workout_exports_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "planned_sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      workout_templates: {
        Row: {
          archived_at: string | null;
          content: NonNullable<Json>;
          created_at: string;
          description: string | null;
          id: string;
          name: string;
          objective: string | null;
          owner_id: string;
          planned_distance_m: number | null;
          planned_duration_s: number | null;
          sport: string;
          tags: string[];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          content: NonNullable<Json>;
          created_at?: string;
          description?: string | null;
          id?: string;
          name: string;
          objective?: string | null;
          owner_id?: string;
          planned_distance_m?: number | null;
          planned_duration_s?: number | null;
          sport: string;
          tags?: string[];
          updated_at?: string;
        };
        Update: {
          archived_at?: string | null;
          content?: NonNullable<Json>;
          created_at?: string;
          description?: string | null;
          id?: string;
          name?: string;
          objective?: string | null;
          owner_id?: string;
          planned_distance_m?: number | null;
          planned_duration_s?: number | null;
          sport?: string;
          tags?: string[];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workout_templates_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      accept_invitation: { Args: { p_token: string }; Returns: string };
      acquire_sync_lease: { Args: { p_connection: string; p_seconds: number }; Returns: boolean };
      admin_accounts: {
        Args: Record<PropertyKey, never>;
        Returns: {
          athletes: number;
          coaches: number;
          created_at: string;
          display_name: string;
          email: string;
          id: string;
          is_admin: boolean;
          is_coach: boolean;
          last_sign_in_at: string;
        }[];
      };
      admin_connection_counts: {
        Args: Record<PropertyKey, never>;
        Returns: {
          connections: number;
          provider: string;
          status: string;
        }[];
      };
      admin_set_admin: { Args: { p_admin: boolean; p_user: string }; Returns: undefined };
      apply_training_plan: {
        Args: { p_athlete: string; p_plan: string; p_publish?: boolean; p_start: string };
        Returns: number;
      };
      associate_activity: { Args: { p_activity: string; p_session: string }; Returns: undefined };
      athlete_sync_status: {
        Args: { p_athletes: string[] };
        Returns: {
          athlete_id: string;
          last_error: string;
          last_sync_at: string;
          provider: string;
          status: string;
        }[];
      };
      athlete_thresholds_at: {
        Args: { p_athlete: string; p_date: string };
        Returns: {
          effective_from: string;
          metric: string;
          sport: string;
          value: number;
        }[];
      };
      calendar_feed: { Args: { p_token: string }; Returns: Json };
      claim_sync_jobs: {
        Args: { p_kinds: string[]; p_limit: number };
        Returns: {
          athlete_id: string | null;
          attempts: number;
          created_at: string;
          dedupe_key: string | null;
          finished_at: string | null;
          id: number;
          kind: string;
          last_error: string | null;
          locked_at: string | null;
          max_attempts: number;
          payload: NonNullable<Json>;
          run_after: string;
          status: string;
          updated_at: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "sync_jobs";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      claim_watch_token: {
        Args: { p_device_code: string };
        Returns: {
          athlete_name: string;
          status: string;
          token: string;
        }[];
      };
      confirm_watch_pairing: { Args: { p_user_code: string }; Returns: string };
      copy_planned_week: {
        Args: { p_athlete: string; p_from: string; p_state?: string; p_to: string };
        Returns: number;
      };
      create_auto_plan: {
        Args: {
          p_event: Json;
          p_inputs?: string;
          p_params: Json;
          p_race: string;
          p_sessions: Json;
          p_start: string;
          p_today: string;
        };
        Returns: string;
      };
      create_calendar_feed: { Args: Record<PropertyKey, never>; Returns: string };
      create_invitation: {
        Args: { p_email?: string; p_valid_hours?: number };
        Returns: {
          expires_at: string;
          invitation_id: string;
          token: string;
        }[];
      };
      current_user_is_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      delete_my_account: { Args: Record<PropertyKey, never>; Returns: undefined };
      dissociate_activity: { Args: { p_activity: string; p_session: string }; Returns: undefined };
      duplicate_planned_session: { Args: { p_date: string; p_session: string }; Returns: string };
      get_invitation_preview: {
        Args: { p_token: string };
        Returns: {
          coach_name: string;
          email_bound: boolean;
          expires_at: string;
          status: string;
        }[];
      };
      mark_notifications_read: { Args: { p_session?: string }; Returns: number };
      notify_missing_feedback: { Args: { p_day?: string }; Returns: number };
      publish_session_draft: { Args: { p_prefer?: string; p_session: string }; Returns: Json };
      purge_my_expired_activities: { Args: Record<PropertyKey, never>; Returns: number };
      rebase_session_draft: { Args: { p_prefer: string; p_session: string }; Returns: Json };
      release_sync_lease: { Args: { p_connection: string }; Returns: undefined };
      revoke_calendar_feed: { Args: Record<PropertyKey, never>; Returns: boolean };
      revoke_coach_link: { Args: { p_link_id: string }; Returns: undefined };
      revoke_invitation: { Args: { p_invitation_id: string }; Returns: undefined };
      revoke_watch_device: { Args: { p_device_id: string }; Returns: undefined };
      run_maintenance: { Args: Record<PropertyKey, never>; Returns: Json };
      save_planned_session: {
        Args: { p_base: Json; p_session: string; p_values: Json };
        Returns: Json;
      };
      save_session_draft: {
        Args: { p_base: Json; p_payload: Json; p_session: string };
        Returns: Json;
      };
      save_training_plan: {
        Args: {
          p_athlete: string;
          p_description?: string;
          p_from: string;
          p_name: string;
          p_weeks: number;
        };
        Returns: string;
      };
      schema_version: { Args: Record<PropertyKey, never>; Returns: string };
      set_coach_permissions: {
        Args: { p_can_edit_plan: boolean; p_can_view_activities: boolean; p_link_id: string };
        Returns: undefined;
      };
      set_strava_sharing: { Args: { p_link_id: string; p_share: boolean }; Returns: boolean };
      start_watch_pairing: {
        Args: { p_device_name?: string };
        Returns: {
          device_code: string;
          expires_at: string;
          user_code: string;
        }[];
      };
      stop_auto_plan: { Args: { p_from: string; p_plan: string }; Returns: number };
      sync_auto_plan: {
        Args: { p_from: string; p_inputs?: string; p_plan: string; p_sessions: Json };
        Returns: Json;
      };
      upsert_strava_activities: { Args: { p_connection: string; p_items: Json }; Returns: number };
      watch_sessions: { Args: { p_token: string }; Returns: Json };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;

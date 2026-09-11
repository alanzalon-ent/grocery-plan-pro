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
  public: {
    Tables: {
      admin_allowlist: {
        Row: {
          created_at: string
          email: string
          id: string
          invited_by: string | null
          is_active: boolean
          updated_at: string
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          invited_by?: string | null
          is_active?: boolean
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          invited_by?: string | null
          is_active?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      admin_deletion_log: {
        Row: {
          action: string
          actor_email: string | null
          actor_id: string | null
          created_at: string
          details: Json
          id: string
          target_id: string | null
          target_label: string | null
          target_type: string
        }
        Insert: {
          action: string
          actor_email?: string | null
          actor_id?: string | null
          created_at?: string
          details?: Json
          id?: string
          target_id?: string | null
          target_label?: string | null
          target_type: string
        }
        Update: {
          action?: string
          actor_email?: string | null
          actor_id?: string | null
          created_at?: string
          details?: Json
          id?: string
          target_id?: string | null
          target_label?: string | null
          target_type?: string
        }
        Relationships: []
      }
      app_config: {
        Row: {
          key: string
          updated_at: string
          value: string
        }
        Insert: {
          key: string
          updated_at?: string
          value: string
        }
        Update: {
          key?: string
          updated_at?: string
          value?: string
        }
        Relationships: []
      }
      categories: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          slug: string
          sort_order: number
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          slug: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          slug?: string
          sort_order?: number
        }
        Relationships: []
      }
      native_push_tokens: {
        Row: {
          created_at: string
          device_label: string | null
          failure_count: number
          id: string
          is_active: boolean
          last_success_at: string | null
          platform: string
          token: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          device_label?: string | null
          failure_count?: number
          id?: string
          is_active?: boolean
          last_success_at?: string | null
          platform?: string
          token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          device_label?: string | null
          failure_count?: number
          id?: string
          is_active?: boolean
          last_success_at?: string | null
          platform?: string
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          audience: string
          body: string
          created_at: string
          data: Json
          event_key: string
          id: string
          kind: string
          order_id: string | null
          order_number: string | null
          read_at: string | null
          recipient_id: string
          store_id: string | null
          title: string
        }
        Insert: {
          audience: string
          body: string
          created_at?: string
          data?: Json
          event_key: string
          id?: string
          kind: string
          order_id?: string | null
          order_number?: string | null
          read_at?: string | null
          recipient_id: string
          store_id?: string | null
          title: string
        }
        Update: {
          audience?: string
          body?: string
          created_at?: string
          data?: Json
          event_key?: string
          id?: string
          kind?: string
          order_id?: string | null
          order_number?: string | null
          read_at?: string | null
          recipient_id?: string
          store_id?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      order_counters: {
        Row: {
          last_seq: number
          order_date: string
        }
        Insert: {
          last_seq?: number
          order_date: string
        }
        Update: {
          last_seq?: number
          order_date?: string
        }
        Relationships: []
      }
      order_items: {
        Row: {
          id: string
          line_total_cents: number
          order_id: string
          product_id: string | null
          product_name: string
          quantity: number
          sku: string | null
          unit: string | null
          unit_price_cents: number
        }
        Insert: {
          id?: string
          line_total_cents: number
          order_id: string
          product_id?: string | null
          product_name: string
          quantity: number
          sku?: string | null
          unit?: string | null
          unit_price_cents: number
        }
        Update: {
          id?: string
          line_total_cents?: number
          order_id?: string
          product_id?: string | null
          product_name?: string
          quantity?: number
          sku?: string | null
          unit?: string | null
          unit_price_cents?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      order_status_history: {
        Row: {
          changed_by: string | null
          created_at: string
          id: string
          note: string | null
          order_id: string
          status: Database["public"]["Enums"]["order_status"]
        }
        Insert: {
          changed_by?: string | null
          created_at?: string
          id?: string
          note?: string | null
          order_id: string
          status: Database["public"]["Enums"]["order_status"]
        }
        Update: {
          changed_by?: string | null
          created_at?: string
          id?: string
          note?: string | null
          order_id?: string
          status?: Database["public"]["Enums"]["order_status"]
        }
        Relationships: [
          {
            foreignKeyName: "order_status_history_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          access_token: string
          cancelled_at: string | null
          created_at: string
          customer_id: string | null
          customer_name: string
          display_no: number
          email: string | null
          fulfillment_method: string
          id: string
          idempotency_key: string | null
          mobile: string
          notes: string | null
          order_number: string
          pricing_mode: string
          status: Database["public"]["Enums"]["order_status"]
          stock_restored_at: string | null
          store_id: string | null
          store_name_snapshot: string | null
          subtotal_cents: number
          total_cents: number
        }
        Insert: {
          access_token: string
          cancelled_at?: string | null
          created_at?: string
          customer_id?: string | null
          customer_name: string
          display_no?: number
          email?: string | null
          fulfillment_method?: string
          id?: string
          idempotency_key?: string | null
          mobile: string
          notes?: string | null
          order_number: string
          pricing_mode?: string
          status?: Database["public"]["Enums"]["order_status"]
          stock_restored_at?: string | null
          store_id?: string | null
          store_name_snapshot?: string | null
          subtotal_cents?: number
          total_cents?: number
        }
        Update: {
          access_token?: string
          cancelled_at?: string | null
          created_at?: string
          customer_id?: string | null
          customer_name?: string
          display_no?: number
          email?: string | null
          fulfillment_method?: string
          id?: string
          idempotency_key?: string | null
          mobile?: string
          notes?: string | null
          order_number?: string
          pricing_mode?: string
          status?: Database["public"]["Enums"]["order_status"]
          stock_restored_at?: string | null
          store_id?: string | null
          store_name_snapshot?: string | null
          subtotal_cents?: number
          total_cents?: number
        }
        Relationships: [
          {
            foreignKeyName: "orders_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          barcode: string | null
          category_id: string | null
          created_at: string
          description: string | null
          id: string
          image_url: string | null
          is_active: boolean
          name: string
          price_cents: number
          product_code: string | null
          sakada_price_cents: number | null
          slug: string
          stock_qty: number | null
          unit: string | null
          updated_at: string
        }
        Insert: {
          barcode?: string | null
          category_id?: string | null
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          name: string
          price_cents?: number
          product_code?: string | null
          sakada_price_cents?: number | null
          slug: string
          stock_qty?: number | null
          unit?: string | null
          updated_at?: string
        }
        Update: {
          barcode?: string | null
          category_id?: string | null
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          name?: string
          price_cents?: number
          product_code?: string | null
          sakada_price_cents?: number | null
          slug?: string
          stock_qty?: number | null
          unit?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email: string | null
          full_name: string | null
          id: string
          last_full_auth_at: string | null
          mobile: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id: string
          last_full_auth_at?: string | null
          mobile?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          last_full_auth_at?: string | null
          mobile?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      push_deliveries: {
        Row: {
          created_at: string
          detail: string | null
          event_key: string
          id: string
          native_token_id: string | null
          notification_id: string
          status: string
          subscription_id: string | null
        }
        Insert: {
          created_at?: string
          detail?: string | null
          event_key: string
          id?: string
          native_token_id?: string | null
          notification_id: string
          status?: string
          subscription_id?: string | null
        }
        Update: {
          created_at?: string
          detail?: string | null
          event_key?: string
          id?: string
          native_token_id?: string | null
          notification_id?: string
          status?: string
          subscription_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "push_deliveries_native_token_id_fkey"
            columns: ["native_token_id"]
            isOneToOne: false
            referencedRelation: "native_push_tokens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "push_deliveries_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "push_deliveries_subscription_id_fkey"
            columns: ["subscription_id"]
            isOneToOne: false
            referencedRelation: "push_subscriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          failure_count: number
          id: string
          last_success_at: string | null
          p256dh: string
          updated_at: string
          user_agent: string | null
          user_id: string
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          failure_count?: number
          id?: string
          last_success_at?: string | null
          p256dh: string
          updated_at?: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          failure_count?: number
          id?: string
          last_success_at?: string | null
          p256dh?: string
          updated_at?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      role_change_log: {
        Row: {
          changed_by: string | null
          created_at: string
          id: string
          new_role: string
          previous_role: string
          target_email: string | null
          target_user_id: string
        }
        Insert: {
          changed_by?: string | null
          created_at?: string
          id?: string
          new_role: string
          previous_role: string
          target_email?: string | null
          target_user_id: string
        }
        Update: {
          changed_by?: string | null
          created_at?: string
          id?: string
          new_role?: string
          previous_role?: string
          target_email?: string | null
          target_user_id?: string
        }
        Relationships: []
      }
      store_settings: {
        Row: {
          currency: string
          description: string | null
          email: string | null
          id: boolean
          logo_url: string | null
          phone: string | null
          pickup_instructions: string | null
          store_name: string
          updated_at: string
        }
        Insert: {
          currency?: string
          description?: string | null
          email?: string | null
          id?: boolean
          logo_url?: string | null
          phone?: string | null
          pickup_instructions?: string | null
          store_name?: string
          updated_at?: string
        }
        Update: {
          currency?: string
          description?: string | null
          email?: string | null
          id?: boolean
          logo_url?: string | null
          phone?: string | null
          pickup_instructions?: string | null
          store_name?: string
          updated_at?: string
        }
        Relationships: []
      }
      stores: {
        Row: {
          applied_at: string
          business_type: string | null
          contact_number: string | null
          created_at: string
          id: string
          notes: string | null
          owner_id: string
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          sakada_status: Database["public"]["Enums"]["sakada_status"]
          store_address: string | null
          store_name: string
          updated_at: string
        }
        Insert: {
          applied_at?: string
          business_type?: string | null
          contact_number?: string | null
          created_at?: string
          id?: string
          notes?: string | null
          owner_id: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          sakada_status?: Database["public"]["Enums"]["sakada_status"]
          store_address?: string | null
          store_name: string
          updated_at?: string
        }
        Update: {
          applied_at?: string
          business_type?: string | null
          contact_number?: string | null
          created_at?: string
          id?: string
          notes?: string | null
          owner_id?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          sakada_status?: Database["public"]["Enums"]["sakada_status"]
          store_address?: string | null
          store_name?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_add_allowlisted_email: { Args: { p_email: string }; Returns: Json }
      admin_cancel_order: {
        Args: { p_note: string; p_order_id: string }
        Returns: Json
      }
      admin_change_order_status: {
        Args: {
          p_next: Database["public"]["Enums"]["order_status"]
          p_note: string
          p_order_id: string
        }
        Returns: Json
      }
      admin_data_quality: { Args: never; Returns: Json }
      admin_delete_products: { Args: { p_ids: string[] }; Returns: Json }
      admin_delete_store: { Args: { p_store_id: string }; Returns: Json }
      admin_deletion_history: { Args: never; Returns: Json }
      admin_duplicate_products: { Args: never; Returns: Json }
      admin_list_accounts: { Args: { p_search?: string }; Returns: Json }
      admin_list_allowlist: { Args: never; Returns: Json }
      admin_list_products: { Args: never; Returns: Json }
      admin_list_stores: { Args: never; Returns: Json }
      admin_purge_customer_records: {
        Args: { p_user_id: string }
        Returns: Json
      }
      admin_remove_allowlisted_email: { Args: { p_id: string }; Returns: Json }
      admin_review_store: {
        Args: {
          p_note: string
          p_status: Database["public"]["Enums"]["sakada_status"]
          p_store_id: string
        }
        Returns: Json
      }
      admin_role_changes: { Args: never; Returns: Json }
      admin_set_allowlist_active: {
        Args: { p_active: boolean; p_id: string }
        Returns: Json
      }
      admin_set_user_role: {
        Args: { p_role: string; p_user_id: string }
        Returns: Json
      }
      admin_strong_duplicates: { Args: never; Returns: Json }
      apply_for_store: {
        Args: {
          p_business_type: string
          p_contact_number: string
          p_notes: string
          p_store_address: string
          p_store_name: string
        }
        Returns: Json
      }
      claim_admin_access: { Args: never; Returns: boolean }
      full_auth_valid: { Args: { _user_id: string }; Returns: boolean }
      get_catalog: { Args: { p_slug?: string }; Returns: Json }
      get_catalog_page: {
        Args: {
          p_category?: string
          p_limit?: number
          p_offset?: number
          p_search?: string
        }
        Returns: Json
      }
      get_order_by_token: {
        Args: { p_order_number: string; p_token: string }
        Returns: Json
      }
      get_product_detail: { Args: { p_slug: string }; Returns: Json }
      get_public_store_settings: { Args: never; Returns: Json }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      has_sakada: { Args: never; Returns: boolean }
      is_admin: { Args: never; Returns: boolean }
      is_staff: { Args: never; Returns: boolean }
      lookup_order: {
        Args: { p_mobile: string; p_order_number: string }
        Returns: Json
      }
      my_auth_status: { Args: never; Returns: Json }
      my_orders: { Args: never; Returns: Json }
      my_role: { Args: never; Returns: string }
      my_store: { Args: never; Returns: Json }
      next_order_number: { Args: never; Returns: string }
      order_public_json: { Args: { p_order_id: string }; Returns: Json }
      place_order: {
        Args: {
          p_customer_name: string
          p_email: string
          p_idempotency_key: string
          p_items: Json
          p_mobile: string
          p_notes: string
        }
        Returns: Json
      }
      price_products: { Args: { p_ids: string[] }; Returns: Json }
      record_full_verification: {
        Args: { p_email?: string; p_full_name?: string; p_mobile?: string }
        Returns: Json
      }
      sync_admin_roles: { Args: never; Returns: undefined }
    }
    Enums: {
      app_role: "admin" | "staff"
      order_status:
        | "pending"
        | "confirmed"
        | "preparing"
        | "ready"
        | "completed"
        | "cancelled"
      sakada_status: "pending" | "approved" | "rejected" | "suspended"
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
  public: {
    Enums: {
      app_role: ["admin", "staff"],
      order_status: [
        "pending",
        "confirmed",
        "preparing",
        "ready",
        "completed",
        "cancelled",
      ],
      sakada_status: ["pending", "approved", "rejected", "suspended"],
    },
  },
} as const

"use server";

import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/** Show or leave out one client's work on your own Home (RLS: only your rows, only clients you can see). */
export async function setClientHiddenOnHome(clientId: string, hidden: boolean) {
  const me = await requireProfile();
  const supabase = await createClient();
  const { error } = hidden
    ? await supabase.from("home_hidden_clients").upsert({ user_id: me.id, client_id: clientId }, { ignoreDuplicates: true })
    : await supabase.from("home_hidden_clients").delete().eq("user_id", me.id).eq("client_id", clientId);
  if (error) return { error: error.message };
  revalidatePath("/");
  return { error: null };
}

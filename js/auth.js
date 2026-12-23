import { supabase } from "./supabase.js";

export async function signIn(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;

  // Confirm this authenticated account is an active SuperAdmin.
  const { data: authorized, error: roleError } = await supabase.rpc("is_super_admin");
  if (roleError) {
    await supabase.auth.signOut();
    throw new Error("Could not verify SuperAdmin access: " + roleError.message);
  }
  if (authorized !== true) {
    await supabase.auth.signOut();
    throw new Error("This account is not an active SuperAdmin.");
  }
  return data.user;
}

export async function getCurrentSession() {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data.session;
}

export async function verifyCurrentUser() {
  const { data: userData, error } = await supabase.auth.getUser();
  if (error || !userData.user) return null;

  const { data: authorized, error: roleError } = await supabase.rpc("is_super_admin");
  if (roleError || authorized !== true) {
    await supabase.auth.signOut();
    return null;
  }
  return userData.user;
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

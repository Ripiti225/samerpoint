import Constants from 'expo-constants'

// Adresse et clé publique du projet Samtrackly, partagées par lib/supabase.js
// et lib/sessionServeur.js (qui ne peuvent pas s'importer l'un l'autre).
export const SUPABASE_URL =
  Constants.expoConfig?.extra?.supabaseUrl ||
  process.env.EXPO_PUBLIC_SUPABASE_URL

export const SUPABASE_CLE_PUBLIQUE =
  Constants.expoConfig?.extra?.supabaseKey ||
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY

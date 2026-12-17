// Datos de tu proyecto de Supabase (Project Settings › API).
// Los dos son PÚBLICOS: van al navegador de todas formas, y lo que protege los
// datos es la seguridad por fila de supabase/schema.sql, no esconder la llave.
// NUNCA pongas aquí la llave "service_role" / "secret": esa se salta la seguridad.
export const SUPABASE_URL = '';      // p. ej. 'https://abcdefghijkl.supabase.co'
export const SUPABASE_ANON_KEY = ''; // la "anon" / "publishable"

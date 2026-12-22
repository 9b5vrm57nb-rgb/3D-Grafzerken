/* Koppeling met de gedeelde database (Supabase). Zie README.md.
   Beide waarden mogen openbaar zijn: de toegang wordt in de database zelf geregeld.
   Zet hier NOOIT een geheime sleutel (sb_secret_... of service_role).
   Leeg gelaten? Dan werkt de app ook, maar bewaart elke browser zijn eigen gegevens. */
window.GRAF_CONFIG = {
  supabaseUrl: 'https://szsgfdnxwklmisfapczk.supabase.co',
  supabaseKey: 'sb_publishable_tAqLwXAHxfD9fTIWlj_7MA_PYy1E5gB',
};

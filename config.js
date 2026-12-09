/*
 * ShipDrop CRM config
 * Supabase project: shipdrop-crm (ap-south-1)
 * The publishable key is safe to publish: every table is protected by row-level security,
 * so without a signed-in user the database returns nothing.
 * Never put the service_role / secret key here.
 */
window.SHIPDROP_CONFIG = {
  supabaseUrl: 'https://kopqqdwretsxnesamokk.supabase.co',
  supabaseAnonKey: 'sb_publishable_rFfaZ65iT27XfNKEp5j1aA_rNGHI9lQ',
  appName: 'ShipDrop CRM',
  supportEmail: 'info@coderegular.com',
  // Optional bot protection: paste a Cloudflare Turnstile site key here and turn on CAPTCHA in Supabase Auth settings.
  turnstileSiteKey: ''
};

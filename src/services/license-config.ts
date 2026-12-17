// Filled in by license-server/setup.sh (or setup.bat). Both are public values: the address of YOUR license server and the
// PUBLIC half of your signing key. Until they are set, this build refuses to run ("no license server configured").
export const LICENSE_SERVER_URL = "";
export const LICENSE_PUBLIC_KEY = "";

// Is a license needed to run this site? false = optional: the site and the plugin work without one (Admin > License still works).
// Set this to true in the copy you SELL. For your own site you can also set the variable NOVAVAULT_LICENSE_REQUIRED to 1 or 0 on Vercel.
export const LICENSE_REQUIRED = false;

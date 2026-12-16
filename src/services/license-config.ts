// Filled in by license-server/setup.sh (or setup.bat). Both are public values: the address of YOUR license server and the
// PUBLIC half of your signing key. Until they are set, this build refuses to run ("no license server configured").
export const LICENSE_SERVER_URL = "https://lcncs.vercel.app";
export const LICENSE_PUBLIC_KEY = "VgZOP7NZu+RYh/JHx7CkXOaOJToXzhO6nDtGL8pg5kU=";

// TEMPORARY: set to true to bring the license check back. While false, every license gate (public pages, plugin API, admin banner) treats the site as licensed.
export const LICENSE_ENFORCED = false;

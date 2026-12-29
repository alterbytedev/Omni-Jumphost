/** Where other-website.mts listens. Is the port taken by another app? `E2E_SSO_PORT=4999 npx playwright test sso` */
export const OTHER_WEBSITE_PORT = Number(process.env.E2E_SSO_PORT || 3999);
export const OTHER_WEBSITE = `http://localhost:${OTHER_WEBSITE_PORT}`;

/**
 * The shop's database is opened only by the live site: the production deployment of the main branch.
 * Preview deployments of other branches never touch real sales, even if variables are ticked for them by mistake.
 * (Outside Vercel, e.g. the shop PC or a droplet, there is nothing to restrict.)
 */
export const databaseAllowed = () =>
  !process.env.VERCEL || (process.env.VERCEL_ENV === "production" && (process.env.VERCEL_GIT_COMMIT_REF || "main") === "main");

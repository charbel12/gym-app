/** Refuse to start a hosted app that could not sign sessions safely. */
if (
  process.env.SPRING_CLUB_HOSTED === "1" &&
  !process.env.SPRING_CLUB_SESSION_SECRET
) {
  console.error("SPRING_CLUB_SESSION_SECRET must be set on the hosted app.");
  process.exit(1);
}

export {};

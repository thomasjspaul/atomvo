import { createContext, useContext } from "react";

/**
 * Where the gym Progress cards read from: the owner's API, or a share link's read-only
 * copy of the same endpoints (/api/share/<token>/…).
 */
export const GymSourceContext = createContext<{ base: string; shared: boolean }>({
  base: "/api/workouts",
  shared: false,
});
export const useGymSource = () => useContext(GymSourceContext);

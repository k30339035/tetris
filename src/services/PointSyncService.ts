const LOCAL_POINT_KEY = "lovehate:tetris-line-points";

export class PointSyncService {
  static getLocalPoints(): number {
    const value = window.localStorage.getItem(LOCAL_POINT_KEY);
    return value ? Number.parseInt(value, 10) || 0 : 0;
  }

  static async awardLinePoints(points: number): Promise<number> {
    const next = PointSyncService.getLocalPoints() + points;
    window.localStorage.setItem(LOCAL_POINT_KEY, String(next));

    const endpoint = import.meta.env.VITE_LOVEHATE_POINTS_ENDPOINT;
    if (!endpoint) {
      return next;
    }

    try {
      await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(import.meta.env.VITE_LOVEHATE_POINTS_TOKEN
            ? { Authorization: `Bearer ${import.meta.env.VITE_LOVEHATE_POINTS_TOKEN}` }
            : {})
        },
        body: JSON.stringify({
          points,
          totalPoints: next,
          source: "tetris_line_clear",
          occurredAt: new Date().toISOString()
        })
      });
    } catch (error) {
      console.warn("Point sync failed:", error);
    }

    return next;
  }
}

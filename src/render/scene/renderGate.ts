/**
 * Decides whether a frame needs drawing (#111). While the shop runs, every
 * frame is drawn. While it is frozen (the game paused: the Tạm dừng screen,
 * or Cài đặt opened from it) the sim, the street, the ambient life and the
 * customers stand still, so the picture only changes when the camera moves,
 * something still eases out (walls, a purchase sparkle), the canvas is
 * resized or cleared, or a setting changes how the scene looks; the canvas
 * keeps the last drawn frame in between.
 */
export interface GateFrame {
  /** True while the scene cannot change by itself (state.paused). */
  frozen: boolean;
  /** Camera pose and projection, compared with the pose of the last drawn frame. */
  pose: ArrayLike<number>;
  /** Something still animating this frame although frozen (walls easing, sparkles). */
  moving: boolean;
}

/**
 * Pose change below which a frozen frame is not drawn again. Camera damping
 * approaches its target exponentially, so the last steps are far below a
 * pixel (world units and unit quaternions, a view about 20 units across).
 */
export const POSE_EPSILON = 1e-5;

export class RenderGate {
  private drawnPose: number[] = [];
  private drawnFrozen = false;
  private dirty = true;

  /** The next frame is drawn: resize, quality, reduced motion, style preview, restored GL context. */
  invalidate(): void {
    this.dirty = true;
  }

  /** True when this frame must be drawn; the caller draws it then. */
  shouldDraw(frame: GateFrame): boolean {
    const draw = !frame.frozen || !this.drawnFrozen || this.dirty || frame.moving || !samePose(this.drawnPose, frame.pose);
    if (draw) {
      this.dirty = false;
      this.drawnFrozen = frame.frozen;
      this.drawnPose.length = frame.pose.length;
      for (let i = 0; i < frame.pose.length; i++) this.drawnPose[i] = frame.pose[i]!;
    }
    return draw;
  }
}

function samePose(a: readonly number[], b: ArrayLike<number>): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (!(Math.abs(a[i]! - b[i]!) <= POSE_EPSILON)) return false;
  return true;
}

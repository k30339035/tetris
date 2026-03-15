/** 그리드 한 칸당 월드 크기 */
export const CELL_SIZE = 1;

/** 그리드 가로 칸 수 */
export const GRID_WIDTH = 10;

/** 그리드 세로 칸 수 */
export const GRID_HEIGHT = 20;

/** 게임 제한 시간(초) */
export const GAME_DURATION_SEC = 180;

/** 한 줄 클리어 시 보너스 점수 (칸 수) */
export const LINE_CLEAR_BONUS = 10;

/** 회전 단계 0~3 (0° / 90° / 180° / 270° CW, Z축) */
export type RotationStep = 0 | 1 | 2 | 3;

/** 테트로미노 타입 (public/models/tetris_blocks 파일명과 매칭) */
export type TetrominoType = "I" | "J" | "L" | "O" | "S" | "T" | "Z";

/** 셀 오프셋 [dx, dy] — 피벗(0,0) 기준 상대 위치 */
export const TETROMINO_SHAPES: Record<TetrominoType, readonly [number, number][]> = {
  I: [[0, 0], [1, 0], [2, 0], [3, 0]],
  J: [[0, 0], [0, 1], [1, 1], [2, 1]],
  L: [[2, 0], [0, 1], [1, 1], [2, 1]],
  O: [[0, 0], [1, 0], [0, 1], [1, 1]],
  S: [[1, 0], [2, 0], [0, 1], [1, 1]],
  T: [[1, 0], [0, 1], [1, 1], [2, 1]],
  Z: [[0, 0], [1, 0], [1, 1], [2, 1]],
};

export const TETROMINO_TYPES: TetrominoType[] = ["I", "J", "L", "O", "S", "T", "Z"];

export function getRandomTetrominoType(): TetrominoType {
  return TETROMINO_TYPES[Math.floor(Math.random() * TETROMINO_TYPES.length)];
}

/** 회전 단계에 따른 셀 오프셋 (Z축 기준 90° CW 회전) */
export function getShapeWithRotation(type: TetrominoType, rotation: RotationStep): [number, number][] {
  let cells = TETROMINO_SHAPES[type].map(([dx, dy]) => [dx, dy] as [number, number]);
  for (let r = 0; r < rotation; r++) {
    cells = cells.map(([dx, dy]) => [dy, -dx] as [number, number]);
  }
  return cells;
}

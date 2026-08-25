export interface Point {
  x: number
  y: number
  pressure?: number
}

export interface Stroke {
  id: string
  boardId: string
  points: Point[]
  color: string
  size: number
  createdBy: string
  createdAt: string
}

// Which gesture a pointer interaction on the canvas performs. 'pen' draws
// a freehand stroke; the rest place/drag a shape (see features/shapes).
export type Tool = 'pen' | 'rectangle' | 'circle' | 'line' | 'text'

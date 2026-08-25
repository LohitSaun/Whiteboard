export type ShapeType = 'rectangle' | 'circle' | 'line' | 'text'

export interface Shape {
  id: string
  boardId: string
  type: ShapeType
  x: number
  y: number
  width: number
  height: number
  rotation: number
  color: string
  textContent: string | null
  createdBy: string
  updatedBy: string
  updatedAt: string
}

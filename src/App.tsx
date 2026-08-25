import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { HomePage } from './pages/HomePage'
import { BoardPage } from './pages/BoardPage'

function App() {
  return (
    <BrowserRouter>
      <div className="h-screen w-screen overflow-hidden bg-gray-50">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/board/:boardId" element={<BoardPage />} />
        </Routes>
      </div>
    </BrowserRouter>
  )
}

export default App

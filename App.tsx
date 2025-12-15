import React from 'react';
import GameCanvas from './components/GameCanvas';

const App: React.FC = () => {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-950 select-none">
      <GameCanvas />
    </div>
  );
};

export default App;
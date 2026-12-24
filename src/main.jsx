import { useEffect, useState } from 'react';
import { Minus, Square, Copy, X } from 'lucide-react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import { App } from './app.jsx';
import './styles.css';
import './studio.css';

function WindowButtons() {
  const [maximized, setMaximized] = useState(false);
  const desktop = window.vibeToolDesktop;
  useEffect(() => desktop.onMaximized(setMaximized), [desktop]);
  return <div className="window-buttons">
    {[['minimize', '最小化', Minus], ['maximize', maximized ? '还原' : '最大化', maximized ? Copy : Square],
      ['close', '关闭窗口', X]].map(([action, label, Icon]) =>
      <button key={action} title={label} aria-label={label} onClick={() => desktop.windowAction(action)}>
        <Icon size={action === 'maximize' ? 14 : 18} /></button>)}
  </div>;
}

createRoot(document.getElementById('root')).render(<>
  <App />
  {window.vibeToolDesktop?.windowAction && <WindowButtons />}
</>);

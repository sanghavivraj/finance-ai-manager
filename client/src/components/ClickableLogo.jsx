import { useState } from 'react';
import { createPortal } from 'react-dom';
import AnimatedLogo from './AnimatedLogo.jsx';
import MoneySplash from './MoneySplash.jsx';

/** The animated logo; clicking it plays the full "Chaos to Clarity" splash. */
export default function ClickableLogo(props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <AnimatedLogo {...props} onClick={() => setOpen(true)} />
      {open && createPortal(<MoneySplash onDone={() => setOpen(false)} />, document.body)}
    </>
  );
}

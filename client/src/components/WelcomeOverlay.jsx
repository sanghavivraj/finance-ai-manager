import MoneySplash from './MoneySplash.jsx';

/** Shown right after a new account is created: the Coin Drop intro with a personal greeting and confetti. */
export default function WelcomeOverlay({ name, onDone }) {
  const first = (name || '').trim().split(/\s+/)[0] || 'there';
  return (
    <MoneySplash
      title={`Welcome, ${first}!`}
      subtitle="Your dashboard is ready"
      confettiOnFull
      onDone={onDone}
    />
  );
}

import { ThemeSwitch } from '@spookydecs/ui';
import { BrandPanel } from './components/BrandPanel';
import { LoginForm } from './components/LoginForm';

/**
 * Split-screen login (approved mockup, #738). Public-style: brand panel left
 * (hidden on narrow screens), sign-in column right with the shared ThemeSwitch.
 * Deliberately not the admin AppHeader — this is a pre-identity page.
 */
export default function App() {
  return (
    <div className="grid min-h-screen grid-cols-1 bg-content1 lg:grid-cols-[5fr_6fr]">
      <BrandPanel />
      <main className="flex flex-col">
        <div className="flex justify-end px-5 pt-4">
          <ThemeSwitch />
        </div>
        <div className="grid flex-1 place-items-center px-5 pb-8 pt-2 sm:px-8">
          <LoginForm />
        </div>
      </main>
    </div>
  );
}

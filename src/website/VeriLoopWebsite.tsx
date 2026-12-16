import { MotionConfig } from 'motion/react';
import { WebsiteNavbar } from './WebsiteNavbar.tsx';
import { HeroSection } from './HeroSection.tsx';
import { ProblemSolutionSection } from './ProblemSolutionSection.tsx';
import { InteractiveArchitectureSection } from './InteractiveArchitectureSection.tsx';
import { InteractiveWorkflowSection } from './InteractiveWorkflowSection.tsx';
import { ValidationShowcaseSection } from './ValidationShowcaseSection.tsx';
import { TechnicalAndTransparencySection } from './TechnicalAndTransparencySection.tsx';
import { DeveloperFooterSection } from './DeveloperFooterSection.tsx';

interface VeriLoopWebsiteProps {
  onOpenConsole: () => void;
}

export function VeriLoopWebsite({ onOpenConsole }: VeriLoopWebsiteProps) {
  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen veriloop-web-shell flex flex-col">
        <a
          href="#hero"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-violet-600 focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
        >
          Skip to content
        </a>

        <WebsiteNavbar onOpenConsole={onOpenConsole} />

        <main className="flex-1">
          <HeroSection onOpenConsole={onOpenConsole} />
          <ProblemSolutionSection />
          <InteractiveArchitectureSection />
          <InteractiveWorkflowSection />
          <ValidationShowcaseSection onOpenConsole={onOpenConsole} />
          <TechnicalAndTransparencySection />
          <DeveloperFooterSection onOpenConsole={onOpenConsole} />
        </main>
      </div>
    </MotionConfig>
  );
}

import fs from 'fs';
import path from 'path';

const files = [
  "/Users/gowtham/Developer/BOT/Automation/app/components/TelegramConnectionModal.tsx",
  "/Users/gowtham/Developer/BOT/Automation/app/components/Header.tsx",
  "/Users/gowtham/Developer/BOT/Automation/app/instruments/page.tsx",
  "/Users/gowtham/Developer/BOT/Automation/app/components/DhanAPIDashboard.tsx",
  "/Users/gowtham/Developer/BOT/Automation/app/automate/page.tsx",
  "/Users/gowtham/Developer/BOT/Automation/app/components/ActiveStrategies.tsx",
  "/Users/gowtham/Developer/BOT/Automation/app/hooks/useMarketData.ts",
  "/Users/gowtham/Developer/BOT/Automation/app/hooks/useSystemHealth.ts",
  "/Users/gowtham/Developer/BOT/Automation/app/hooks/useOrdersData.ts",
  "/Users/gowtham/Developer/BOT/Automation/app/hooks/useDhanCredentials.ts",
  "/Users/gowtham/Developer/BOT/Automation/app/hooks/useOrdersDataGlobal.ts",
  "/Users/gowtham/Developer/BOT/Automation/app/hooks/useNotifications.ts",
  "/Users/gowtham/Developer/BOT/Automation/app/hooks/usePortfolioData.ts",
  "/Users/gowtham/Developer/BOT/Automation/app/hooks/useGoldData.ts",
  "/Users/gowtham/Developer/BOT/Automation/app/components/PositionCard.tsx",
  "/Users/gowtham/Developer/BOT/Automation/app/hooks/useUnreadNotificationCount.ts",
  "/Users/gowtham/Developer/BOT/Automation/app/trade/page.tsx",
  "/Users/gowtham/Developer/BOT/Automation/app/automate/[id]/ViewZonesModal.tsx",
  "/Users/gowtham/Developer/BOT/Automation/app/automate/[id]/ClientPage.tsx",
  "/Users/gowtham/Developer/BOT/Automation/app/contexts/KillSwitchContext.tsx",
  "/Users/gowtham/Developer/BOT/Automation/app/automate/[id]/AddZoneModal.tsx",
  "/Users/gowtham/Developer/BOT/Automation/app/hooks/useDhanMode.ts",
  "/Users/gowtham/Developer/BOT/Automation/app/hooks/useDhanProfile.ts"
];

const target = "/Users/gowtham/Developer/BOT/Automation/app/lib/apiClient";

for (const file of files) {
  const dir = path.dirname(file);
  let relPath = path.relative(dir, target);
  if (!relPath.startsWith('.')) {
      relPath = './' + relPath;
  }
  let content = fs.readFileSync(file, 'utf8');
  content = content.replace("import { apiFetch } from '';", `import { apiFetch } from '${relPath}';`);
  fs.writeFileSync(file, content, 'utf8');
  console.log(`Fixed import in ${path.basename(file)} to use '${relPath}'`);
}

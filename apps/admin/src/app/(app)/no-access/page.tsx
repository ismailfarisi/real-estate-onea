import Link from 'next/link';
import { PageHead } from '@/components/ui';

export default function NoAccess() {
  return (
    <PageHead title="This part isn’t open to your role" intro={<>Your role doesn’t include this area. If you need it for your work, ask an admin to change your role. <Link href="/">Back to the start</Link></>} />
  );
}

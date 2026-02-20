// This is now just a Server Component to allow generateStaticParams with output:export
import { INSTRUMENTS } from './data';
import ClientPage from './ClientPage';

export function generateStaticParams() {
    return Object.keys(INSTRUMENTS).map((id) => ({
        id: id,
    }));
}

export default function InstrumentDetailPage({
    params,
}: {
    params: { id: string };
}) {
    return <ClientPage params={params} />;
}

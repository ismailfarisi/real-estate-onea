import { searchRoute } from '@/components/search-page';

const route = searchRoute('buy');
export const revalidate = 60;
export const generateMetadata = route.generateMetadata;
export default route.Page;

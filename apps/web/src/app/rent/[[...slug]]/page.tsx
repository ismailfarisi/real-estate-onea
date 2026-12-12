import { searchRoute } from '@/components/search-page';

const route = searchRoute('rent');
export const revalidate = 60;
export const generateMetadata = route.generateMetadata;
export default route.Page;

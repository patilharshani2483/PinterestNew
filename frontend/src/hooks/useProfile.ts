import { api } from '@/services/api';
import { useQuery } from './useQuery';

export const useProfile = () => useQuery('profile', api.profile);

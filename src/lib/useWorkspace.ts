import { useEffect, useState } from 'react';

import { supabase } from './supabase';

// Who is signed in and what they may do. The database always has the
// final say. This only decides which buttons the screen shows.
export type Workspace = {
  loading: boolean;
  businessId: string | null;
  role: string | null;
};

export function useWorkspace(): Workspace {
  const [state, setState] = useState<Workspace>({
    loading: true,
    businessId: null,
    role: null,
  });

  useEffect(() => {
    let alive = true;

    async function find() {
      const { data: auth } = await supabase.auth.getUser();

      if (!auth.user) {
        return { businessId: null, role: null };
      }

      const { data } = await supabase
        .from('profiles')
        .select('business_id, role')
        .eq('id', auth.user.id)
        .maybeSingle();

      return {
        businessId: (data?.business_id as string | undefined) ?? null,
        role: (data?.role as string | undefined) ?? null,
      };
    }

    find()
      .catch(() => ({ businessId: null, role: null }))
      .then((found) => {
        if (alive) {
          setState({ loading: false, ...found });
        }
      });

    return () => {
      alive = false;
    };
  }, []);

  return state;
}

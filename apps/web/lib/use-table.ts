'use client';

import { useMemo, useCallback, useEffect, useState } from 'react';
import { useSearchParams, usePathname } from 'next/navigation';
import { usePrefs } from './prefs';
import { matches } from './search';

export type SortDir = 'asc' | 'desc';
export type SortState<T> = { key: keyof T; dir: SortDir } | null;

type Options<T> = {
  /** 검색 대상 글자 (예: (m) => `${m.name} ${m.lolId}`). 주면 query·setQuery 로 검색된다 (초성 가능) */
  searchText?: (row: T) => string;
  initialSort?: SortState<T>;
  /**
   * URL query sync 네임스페이스. 지정 시 ?<key>_page=2&<key>_size=20&<key>_sort=name:asc 로 반영.
   * 미지정 시 로컬 state만 사용.
   */
  urlKey?: string;
};

export function useTable<T>(data: T[], opts: Options<T> = {}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const { urlKey, initialSort = null, searchText } = opts;
  // 한 페이지 개수: 주소(이번에만) > 내 설정
  const initialPageSize = usePrefs().prefs.pageSize;

  // ---- URL 모드 ----
  const pageParam = urlKey ? `${urlKey}_page` : null;
  const sizeParam = urlKey ? `${urlKey}_size` : null;
  const sortParam = urlKey ? `${urlKey}_sort` : null;

  const urlPage = urlKey ? parseInt(searchParams.get(pageParam!) ?? '', 10) : NaN;
  const urlSize = urlKey ? parseInt(searchParams.get(sizeParam!) ?? '', 10) : NaN;
  const urlSortRaw = urlKey ? searchParams.get(sortParam!) : null;
  const urlSort: SortState<T> = useMemo(() => {
    if (!urlSortRaw) return initialSort;
    const [k, d] = urlSortRaw.split(':');
    if (k && (d === 'asc' || d === 'desc')) return { key: k as keyof T, dir: d };
    return initialSort;
  }, [urlSortRaw, initialSort]);

  // 검색어는 한글 조합이 끊기지 않게 state 로 들고, 주소에는 따라 적기만 한다
  const [query, setQueryState] = useState(urlKey ? searchParams.get(`${urlKey}_q`) ?? '' : '');

  // ---- 로컬 state 모드 ----
  const [localPage, setLocalPage] = useState(1);
  const [localSizeRaw, setLocalSize] = useState<number | null>(null);
  const localSize = localSizeRaw ?? initialPageSize;
  const [localSort, setLocalSort] = useState<SortState<T>>(initialSort);

  // 통합 값
  const page = urlKey ? (Number.isFinite(urlPage) && urlPage > 0 ? urlPage : 1) : localPage;
  const pageSize = urlKey
    ? (Number.isFinite(urlSize) && urlSize > 0 ? urlSize : initialPageSize)
    : localSize;
  const sort = urlKey ? urlSort : localSort;

  const writeUrl = useCallback(
    (patch: { page?: number; size?: number; sort?: SortState<T>; q?: string }) => {
      const params = new URLSearchParams(window.location.search);
      if (patch.page !== undefined) {
        if (patch.page === 1) params.delete(pageParam!);
        else params.set(pageParam!, String(patch.page));
      }
      if (patch.size !== undefined) {
        if (patch.size === initialPageSize) params.delete(sizeParam!);
        else params.set(sizeParam!, String(patch.size));
      }
      if (patch.sort !== undefined) {
        if (patch.sort === null) params.delete(sortParam!);
        else params.set(sortParam!, `${String(patch.sort.key)}:${patch.sort.dir}`);
      }
      if (patch.q !== undefined) {
        if (patch.q) params.set(`${urlKey}_q`, patch.q);
        else params.delete(`${urlKey}_q`);
      }
      const qs = params.toString();
      // 화면 안에서만 바뀌는 값이라 서버를 다시 부르지 않는다
      window.history.replaceState(null, '', qs ? `${pathname}?${qs}` : pathname);
    },
    [urlKey, pageParam, sizeParam, sortParam, initialPageSize, pathname],
  );

  const setPage = useCallback(
    (p: number) => {
      if (urlKey) writeUrl({ page: p });
      else setLocalPage(p);
    },
    [urlKey, writeUrl],
  );

  const setQuery = useCallback(
    (q: string) => {
      setQueryState(q);
      if (urlKey) writeUrl({ q, page: 1 });
      else setLocalPage(1);
    },
    [urlKey, writeUrl],
  );

  const setPageSize = useCallback(
    (size: number) => {
      if (urlKey) writeUrl({ size, page: 1 });
      else {
        setLocalSize(size);
        setLocalPage(1);
      }
    },
    [urlKey, writeUrl],
  );

  const toggleSort = useCallback(
    (key: keyof T) => {
      const current = sort;
      let next: SortState<T>;
      if (!current || current.key !== key) next = { key, dir: 'asc' };
      else if (current.dir === 'asc') next = { key, dir: 'desc' };
      else next = null;
      if (urlKey) writeUrl({ sort: next, page: 1 });
      else {
        setLocalSort(next);
        setLocalPage(1);
      }
    },
    [urlKey, sort, writeUrl],
  );

  // 정렬 적용
  const found = searchText && query.trim() ? data.filter((r) => matches(searchText(r), query)) : data;
  const sorted = useMemo(() => {
    if (!sort) return found;
    const arr = [...found];
    arr.sort((a, b) => {
      const av = (a as any)[sort.key];
      const bv = (b as any)[sort.key];
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      let cmp: number;
      if (typeof av === 'number' && typeof bv === 'number') cmp = av - bv;
      else cmp = String(av).localeCompare(String(bv));
      return sort.dir === 'asc' ? cmp : -cmp;
    });
    return arr;
  }, [found, sort]);

  const totalItems = sorted.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = useMemo(
    () => sorted.slice((safePage - 1) * pageSize, safePage * pageSize),
    [sorted, safePage, pageSize],
  );

  // page 범위 초과 시 1로 복귀
  useEffect(() => {
    if (urlKey && page > totalPages && totalItems > 0) writeUrl({ page: 1 });
    if (!urlKey && page > totalPages && totalItems > 0) setLocalPage(1);
  }, [urlKey, page, totalPages, totalItems, writeUrl]);

  return {
    data: paged,
    page: safePage,
    setPage,
    pageSize,
    setPageSize,
    sort,
    toggleSort,
    totalPages,
    totalItems,
    query,
    setQuery,
  };
}

/**
 * 현재 pathname + searchParams 를 쿼리문자열로 반환.
 * 수정 페이지에 return URL로 넘길 때 사용.
 */
export function useCurrentUrl(): string {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const qs = searchParams.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

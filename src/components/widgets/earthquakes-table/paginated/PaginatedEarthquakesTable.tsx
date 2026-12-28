'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { EarthquakesTable, EarthquakeProps, columns } from '@/components/widgets';
import { getEarthquakesData, parseEarthquakes } from '@/services';
import { latestIsoTimestamp } from '@/components/widgets/ssn-source/SsnSource';
import { Button } from '@/components/ui';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEarthquakesData } from '@/components/providers';

const PAGE_SIZE = 25;

export function PaginatedEarthquakesTable({
  updatedAt,
  showSource = true,
}: {
  updatedAt?: string;
  showSource?: boolean;
}) {
  const { earthquakes, setEarthquakes, setSelected } = useEarthquakesData();
  const [page, setPage] = useState(1);
  const statusRef = useRef<HTMLParagraphElement>(null);

  // Keep the label paired with the rows in the shared table/map provider.
  const [shown, setShown] = useState<{ current: number; total?: number }>({ current: 1 });
  const {
    data, isSuccess, isError, isFetching, isPlaceholderData, refetch,
  } = useQuery({
    queryKey: ['earthquakes-data', page],
    queryFn: () => getEarthquakesData(PAGE_SIZE, page),
    placeholderData: keepPreviousData,
    retry: false,
  });

  const changing = isFetching || isPlaceholderData || shown.current !== page;
  const blocked = isError || changing;
  const pageLabel = shown.total ? `Página ${shown.current} de ${shown.total}` : `Página ${shown.current}`;

  const returnToShownPage = () => {
    setPage(shown.current);
    statusRef.current?.focus();
  };

  const handlePrevious = () => {
    if (page === 1) return;
    setPage((prev) => prev - 1);
  };

  const handleNext = () => {
    setPage((prev) => prev + 1);
  };

  const handleRowClick = (row: EarthquakeProps) => {
    setSelected(row);
  };

  useEffect(() => {
    if (!isSuccess || isPlaceholderData || data?.pagination?.current !== page) return;
    setEarthquakes(parseEarthquakes(data.data));
    setShown({ current: page, total: data.pagination.total });
  }, [data, isSuccess, isPlaceholderData, page, setEarthquakes]);

  const pageUpdatedAt = latestIsoTimestamp(earthquakes.map((earthquake) => earthquake.isoDate))
    || updatedAt;

  return (
    <>
      <EarthquakesTable
        columns={columns}
        data={earthquakes}
        updatedAt={pageUpdatedAt}
        showSource={showSource}
        onRowClick={(row) => handleRowClick(row)}
      />
      {isError && (
        <div className="mt-4 text-center">
          <p role="alert">
            {`No se pudo cargar la página ${page}.`}
            {earthquakes.length > 0 && ` Se conservan los datos de la página ${shown.current}.`}
          </p>
          <Button variant="outline" onClick={() => refetch()} disabled={isFetching}>
            Reintentar
          </Button>
          {page !== shown.current && (
            <Button type="button" variant="ghost" onClick={returnToShownPage}>
              Volver a la página mostrada
            </Button>
          )}
        </div>
      )}
      <section className="mx-auto mt-12 flex w-full max-w-7xl items-center justify-center gap-2 pb-12">
        <Button variant="ghost" onClick={handlePrevious} disabled={blocked || page === 1} aria-label="Página anterior">
          <ChevronLeft size={24} />
        </Button>

        <p ref={statusRef} tabIndex={-1} className="font-semibold" role="status">
          {shown.total === 0 ? 'Sin resultados' : pageLabel}
          {!isError && changing && ` · Cargando página ${page}…`}
        </p>
        <Button variant="ghost" onClick={handleNext} disabled={blocked || !shown.total || page >= shown.total} aria-label="Página siguiente">
          <ChevronRight size={24} />
        </Button>
      </section>
    </>
  );
}

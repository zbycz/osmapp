import React from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { Box, Button, Typography } from '@mui/material';
import LogoOsmapp from '../src/assets/LogoOsmapp';
import { LogoOpenClimbing } from '../src/assets/LogoOpenClimbing';
import { PROJECT_ID } from '../src/services/project';

// Rendered without _app's map/overlay shell so a runtime error never depends on
// map data, cookies, or intl state to display a way back home.
export default function Custom500() {
  const isOpenClimbing = PROJECT_ID === 'openclimbing';

  return (
    <>
      <Head>
        <title>500 - Internal Server Error</title>
      </Head>
      <Box
        component="main"
        sx={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 2,
          px: 3,
          textAlign: 'center',
        }}
      >
        {isOpenClimbing ? (
          <LogoOpenClimbing width={96} />
        ) : (
          <LogoOsmapp width={96} height={96} />
        )}
        <Typography variant="h4" component="h1" fontWeight={700}>
          500
        </Typography>
        <Typography variant="body1" color="text.secondary" maxWidth={420}>
          Something went wrong while loading this page.
        </Typography>
        <Button component={Link} href="/" variant="contained" sx={{ mt: 1 }}>
          Back to homepage
        </Button>
      </Box>
    </>
  );
}

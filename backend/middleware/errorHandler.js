export function errorHandler(err, req, res, next) {
  console.error('Error:', err.message);
  console.error(err.stack);

  const status = err.status || 500;
  res.status(status).json({
    success: false,
    error: err.message || 'Internal server error',
  });
}

export function notFound(req, res) {
  res.status(404).json({
    success: false,
    error: `Route ${req.method} ${req.url} not found`,
  });
}

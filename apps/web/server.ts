const port = Number(process.env.PORT ?? 3001);
const distRoot = new URL("./dist/", import.meta.url);

const server = Bun.serve({
  port,
  async fetch(request: Request) {
    const url = new URL(request.url);
    const pathname = url.pathname === "/" ? "/index.html" : url.pathname;
    const file = Bun.file(new URL(`.${pathname}`, distRoot));

    if (await file.exists()) {
      return new Response(file);
    }

    return new Response(Bun.file(new URL("./index.html", distRoot)));
  },
});

console.log(`Web listening on ${server.port}`);

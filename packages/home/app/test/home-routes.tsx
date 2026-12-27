import { useLoaderData } from "react-router";

import AnswersLayout, {
  loader as answersLoader,
  shouldRevalidate,
} from "../routes/answers";
import Home, { loader } from "../routes/home";

/** Home and the route above it, each given its data as the framework does. */
export const homeRoutes = [
  {
    loader: (args: unknown) =>
      answersLoader(args as Parameters<typeof answersLoader>[0]),
    shouldRevalidate,
    Component: function LoadedAnswers() {
      const loaderData = useLoaderData<typeof answersLoader>();
      return (
        <AnswersLayout
          {...({ loaderData } as Parameters<typeof AnswersLayout>[0])}
        />
      );
    },
    children: [
      {
        index: true,
        loader: (args: unknown) => loader(args as Parameters<typeof loader>[0]),
        Component: function LoadedHome() {
          const loaderData = useLoaderData<typeof loader>();
          return <Home {...({ loaderData } as Parameters<typeof Home>[0])} />;
        },
      },
    ],
  },
];

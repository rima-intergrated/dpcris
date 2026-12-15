/** @type {import('tailwindcss').Config} */
// MACRA branding (entire system): primary red #FE0002 with darker red shades,
// a neutral gray scale (ink #212121 replaces pure black — easier on the eyes), and white.
// Gray scale is pure neutral (R=G=B) so it pairs with the red without a blue/green cast.
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        macra: {
          red: "#FE0002",
          primary: "#FE0002",
          redDark: "#C40002",
          redDeep: "#8F0002",
          ink: "#212121",
          white: "#FFFFFF",
        },
        gray: {
          50: "#F8F8F8",
          100: "#F1F1F1",
          200: "#E3E3E3",
          300: "#CFCFCF",
          400: "#9E9E9E",
          500: "#757575",
          600: "#5C5C5C",
          700: "#424242",
          800: "#2E2E2E",
          900: "#212121",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "Segoe UI", "Roboto", "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 3px rgba(33,33,33,0.08), 0 4px 14px rgba(33,33,33,0.05)",
      },
    },
  },
  plugins: [],
};

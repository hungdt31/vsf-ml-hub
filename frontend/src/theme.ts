import { createTheme } from "@mui/material/styles";

export const theme = createTheme({
  palette: {
    mode: "light",
    primary: {
      main: "#202124",
      light: "#3C4043",
      dark: "#000000",
      contrastText: "#FFFFFF",
    },
    secondary: {
      main: "#20BEFF",
      light: "#E8F7FF",
      dark: "#0089C4",
      contrastText: "#202124",
    },
    background: {
      default: "#FFFFFF",
      paper: "#FFFFFF",
    },
    text: {
      primary: "#202124",
      secondary: "#5F6368",
    },
    divider: "#E8EAED",
  },
  shape: {
    borderRadius: 12,
  },
  typography: {
    fontFamily: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    h4: { fontWeight: 700, letterSpacing: "-0.02em" },
    h5: { fontWeight: 700, letterSpacing: "-0.015em" },
    h6: { fontWeight: 700 },
    subtitle1: { fontWeight: 600 },
    subtitle2: { fontWeight: 600 },
    button: { textTransform: "none", fontWeight: 600 },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        "input:-webkit-autofill, input:-webkit-autofill:hover, input:-webkit-autofill:focus, input:-webkit-autofill:active": {
          WebkitBoxShadow: "0 0 0 1000px #FFFFFF inset !important",
          WebkitTextFillColor: "#202124 !important",
          caretColor: "#202124",
          transition: "background-color 9999s ease-in-out 0s",
        },
      },
    },
    MuiButton: {
      styleOverrides: {
        root: {
          borderRadius: 9999,
          boxShadow: "none",
          whiteSpace: "nowrap",
          "&:hover": { boxShadow: "none" },
        },
        sizeSmall: {
          paddingLeft: 14,
          paddingRight: 14,
        },
      },
    },
    MuiCard: {
      defaultProps: { variant: "outlined" },
      styleOverrides: {
        root: {
          borderRadius: 16,
          borderColor: "#DADCE0",
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        outlined: {
          borderColor: "#DADCE0",
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          fontWeight: 600,
        },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: 12,
          backgroundColor: "#FFFFFF",
          transition: "border-color 0.15s ease, box-shadow 0.15s ease",
          "& .MuiOutlinedInput-notchedOutline": {
            borderColor: "#DADCE0",
          },
          "&:hover .MuiOutlinedInput-notchedOutline": {
            borderColor: "#9AA0A6",
          },
          "&.Mui-focused": {
            boxShadow: "0 0 0 3px rgba(32, 190, 255, 0.16)",
          },
          "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
            borderColor: "#20BEFF",
            borderWidth: 1.5,
          },
        },
      },
    },
  },
});

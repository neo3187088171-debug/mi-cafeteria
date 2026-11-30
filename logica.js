/* Cálculos de Mi Cafetería. Funciones puras: sirven en el navegador y en node. */
(function (raiz) {
  'use strict';

  var CATALOGO = [
    ['almuerzo-economico', 'Almuerzo Económico', 16000],
    ['torta-casera', 'Torta Casera (chocolate, naranja)', 8000],
    ['pastel-hojaldrado', 'Pastel Hojaldrado 130g', 8000],
    ['papa-rellena', 'Papa Rellena', 5200],
    ['arepa-huevo', 'Arepa Huevo', 5200],
    ['marranita', 'Marranita', 5200],
    ['aborrajado', 'Aborrajado', 4400],
    ['huevos-tomate-cebolla', 'Huevos con tomate y cebolla', 4000],
    ['halls-barra-azul', 'Halls Barra Azul', 3300],
    ['cafe-tinto', 'Café Tinto 7 Onzas', 2300],
    ['empanada-carne', 'Empanada de Carne', 2000]
  ];

  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
    'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

  function estadoInicial() {
    return {
      version: 1,
      productos: CATALOGO.map(function (p) {
        return { id: p[0], nombre: p[1], precio: p[2], activo: true };
      }),
      compras: [],
      cobros: {},
      incompletos: {},
      ultimoRespaldo: null,
      pendienteDesde: null
    };
  }

  function dos(n) { return (n < 10 ? '0' : '') + n; }

  /* Fecha y hora LOCALES del celular (nunca UTC). */
  function fechaLocal(d) {
    return d.getFullYear() + '-' + dos(d.getMonth() + 1) + '-' + dos(d.getDate());
  }
  function horaLocal(d) {
    return dos(d.getHours()) + ':' + dos(d.getMinutes()) + ':' + dos(d.getSeconds());
  }

  function mesDe(fecha) { return fecha.slice(0, 7); }

  function diasDelMes(mes) {
    var a = Number(mes.slice(0, 4)), m = Number(mes.slice(5, 7));
    return new Date(a, m, 0).getDate();
  }

  function rangoMes(mes) {
    return { desde: mes + '-01', hasta: mes + '-' + dos(diasDelMes(mes)) };
  }

  function moverMes(mes, delta) {
    var a = Number(mes.slice(0, 4)), m = Number(mes.slice(5, 7));
    var d = new Date(a, m - 1 + delta, 1);
    return d.getFullYear() + '-' + dos(d.getMonth() + 1);
  }

  function nombreMes(mes) {
    return MESES[Number(mes.slice(5, 7)) - 1] + ' ' + mes.slice(0, 4);
  }

  function pesos(valor) {
    var signo = valor < 0 ? '-' : '';
    return signo + '$' + String(Math.abs(Math.round(valor))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  function subtotal(c) { return c.precio * c.cantidad; }

  function sumar(compras) {
    return compras.reduce(function (t, c) { return t + subtotal(c); }, 0);
  }

  function unidades(compras) {
    return compras.reduce(function (t, c) { return t + c.cantidad; }, 0);
  }

  function comprasDelMes(estado, mes) {
    return estado.compras.filter(function (c) { return mesDe(c.fecha) === mes; })
      .sort(function (a, b) {
        return (b.fecha + b.hora).localeCompare(a.fecha + a.hora);
      });
  }

  function porDia(compras) {
    var dias = [];
    compras.forEach(function (c) {
      var ultimo = dias[dias.length - 1];
      if (!ultimo || ultimo.fecha !== c.fecha) {
        ultimo = { fecha: c.fecha, compras: [] };
        dias.push(ultimo);
      }
      ultimo.compras.push(c);
    });
    dias.forEach(function (d) { d.total = sumar(d.compras); });
    return dias;
  }

  function porProducto(compras) {
    var mapa = new Map();
    compras.forEach(function (c) {
      var r = mapa.get(c.productoId);
      if (!r) {
        r = { productoId: c.productoId, nombre: c.nombre, cantidad: 0, total: 0 };
        mapa.set(c.productoId, r);
      }
      r.cantidad += c.cantidad;
      r.total += subtotal(c);
    });
    return Array.from(mapa.values()).sort(function (a, b) { return b.total - a.total; });
  }

  /* Productos activos, los más pedidos primero. */
  function productosOrdenados(estado) {
    var veces = new Map();
    estado.compras.forEach(function (c) {
      veces.set(c.productoId, (veces.get(c.productoId) || 0) + c.cantidad);
    });
    return estado.productos.filter(function (p) { return p.activo; })
      .sort(function (a, b) {
        return (veces.get(b.id) || 0) - (veces.get(a.id) || 0) ||
          a.nombre.localeCompare(b.nombre, 'es');
      });
  }

  /* diferencia > 0: cobraron más de lo registrado. */
  function compararCobro(estado, mes) {
    var cobrado = estado.cobros[mes];
    var registrado = sumar(comprasDelMes(estado, mes));
    if (cobrado === undefined) return { registrado: registrado, cobrado: null, diferencia: null };
    return { registrado: registrado, cobrado: cobrado, diferencia: cobrado - registrado };
  }

  function esEntero(v, min, max) {
    return Number.isInteger(v) && v >= min && v <= max;
  }
  function esTexto(v, max) {
    return typeof v === 'string' && v.trim().length > 0 && v.length <= max;
  }
  function esFecha(v) {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
    var m = Number(v.slice(5, 7)), d = Number(v.slice(8, 10));
    return m >= 1 && m <= 12 && d >= 1 && d <= diasDelMes(mesDe(v));
  }
  function esMes(v) { return /^\d{4}-(0[1-9]|1[0-2])$/.test(v); }
  function esObjeto(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }

  /* Valida un respaldo y devuelve una copia limpia. Lanza Error si algo no sirve. */
  function validar(datos) {
    function fallo(texto) { throw new Error(texto); }
    if (!esObjeto(datos) || datos.version !== 1 ||
        !Array.isArray(datos.productos) || !Array.isArray(datos.compras)) {
      fallo('El archivo no es un respaldo de Mi Cafetería.');
    }
    var limpio = {
      version: 1, productos: [], compras: [], cobros: {}, incompletos: {},
      ultimoRespaldo: esFecha(datos.ultimoRespaldo) ? datos.ultimoRespaldo : null,
      pendienteDesde: esFecha(datos.pendienteDesde) ? datos.pendienteDesde : null
    };
    var vistos = new Set();
    datos.productos.forEach(function (p, i) {
      if (!esObjeto(p) || !esTexto(p.id, 100) || !esTexto(p.nombre, 80) ||
          !esEntero(p.precio, 0, 10000000)) fallo('Producto ' + (i + 1) + ' con datos inválidos.');
      if (vistos.has(p.id)) return;
      vistos.add(p.id);
      limpio.productos.push({ id: p.id, nombre: p.nombre, precio: p.precio, activo: p.activo !== false });
    });
    var ids = new Set();
    datos.compras.forEach(function (c, i) {
      if (!esObjeto(c) || !esTexto(c.id, 100) || !esFecha(c.fecha) || !esTexto(c.productoId, 100) ||
          !esTexto(c.nombre, 80) || !esEntero(c.precio, 0, 10000000) || !esEntero(c.cantidad, 1, 99)) {
        fallo('Compra ' + (i + 1) + ' con datos inválidos.');
      }
      if (ids.has(c.id)) return;
      ids.add(c.id);
      var hora = typeof c.hora === 'string' && /^\d{2}:\d{2}:\d{2}$/.test(c.hora) ? c.hora : '';
      limpio.compras.push({ id: c.id, fecha: c.fecha, hora: hora, productoId: c.productoId,
        nombre: c.nombre, precio: c.precio, cantidad: c.cantidad });
    });
    if (esObjeto(datos.cobros)) {
      Object.keys(datos.cobros).forEach(function (mes) {
        if (!esMes(mes) || !esEntero(datos.cobros[mes], 0, 100000000)) fallo('Cobro con datos inválidos.');
        limpio.cobros[mes] = datos.cobros[mes];
      });
    }
    if (esObjeto(datos.incompletos)) {
      Object.keys(datos.incompletos).forEach(function (mes) {
        if (esMes(mes) && datos.incompletos[mes] === true) limpio.incompletos[mes] = true;
      });
    }
    return limpio;
  }

  /* Suma al estado actual lo que falte. Lo que ya está en el celular manda. */
  function combinar(actual, entrante) {
    var r = JSON.parse(JSON.stringify(actual));
    var productos = new Set(r.productos.map(function (p) { return p.id; }));
    var compras = new Set(r.compras.map(function (c) { return c.id; }));
    var agregadas = 0;
    entrante.productos.forEach(function (p) {
      if (!productos.has(p.id)) { r.productos.push(Object.assign({}, p)); productos.add(p.id); }
    });
    entrante.compras.forEach(function (c) {
      if (!compras.has(c.id)) { r.compras.push(Object.assign({}, c)); compras.add(c.id); agregadas++; }
    });
    ['cobros', 'incompletos'].forEach(function (campo) {
      Object.keys(entrante[campo]).forEach(function (mes) {
        if (r[campo][mes] === undefined) r[campo][mes] = entrante[campo][mes];
      });
    });
    return { estado: r, agregadas: agregadas };
  }

  function celda(v) {
    var t = String(v);
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(t)) t = "'" + t; // evita fórmulas en Excel
    return /[;"\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  }

  function csvMes(estado, mes) {
    var compras = comprasDelMes(estado, mes).reverse();
    var filas = [['Fecha', 'Hora', 'Producto', 'Cantidad', 'Valor unitario', 'Total']];
    compras.forEach(function (c) {
      filas.push([c.fecha, c.hora, c.nombre, c.cantidad, c.precio, subtotal(c)]);
    });
    filas.push(['', '', 'TOTAL', unidades(compras), '', sumar(compras)]);
    return '﻿' + filas.map(function (f) { return f.map(celda).join(';'); }).join('\r\n');
  }

  function diasEntre(desde, hasta) {
    return Math.round((Date.parse(hasta) - Date.parse(desde)) / 86400000);
  }

  /* Avisa si hay cambios sin respaldar desde hace más de 7 días. */
  function necesitaRespaldo(estado, hoy) {
    return !!estado.pendienteDesde && diasEntre(estado.pendienteDesde, hoy) > 7;
  }

  var api = {
    estadoInicial: estadoInicial, fechaLocal: fechaLocal, horaLocal: horaLocal, mesDe: mesDe,
    diasDelMes: diasDelMes, rangoMes: rangoMes, moverMes: moverMes, nombreMes: nombreMes,
    pesos: pesos, subtotal: subtotal, sumar: sumar, unidades: unidades,
    comprasDelMes: comprasDelMes, porDia: porDia, porProducto: porProducto,
    productosOrdenados: productosOrdenados, compararCobro: compararCobro, esFecha: esFecha,
    validar: validar, combinar: combinar, csvMes: csvMes, necesitaRespaldo: necesitaRespaldo
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.Logica = api;
})(this);

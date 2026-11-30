/* Pantallas de Mi Cafetería. Todo el texto se pinta con textContent. */
(function () {
  'use strict';
  var L = window.Logica;
  var CLAVE = 'micafeteria:v1';

  function $(id) { return document.getElementById(id); }
  function hoy() { return L.fechaLocal(new Date()); }

  var soloLectura = false;
  var estado = cargar();
  var mesVisto = L.mesDe(hoy());
  var cantidad = 1;
  var fechaManual = false;
  var porDeshacer = null;
  var temporizador = null;
  var compraEnEdicion = null;
  var productoEnEdicion = null;
  var porImportar = null;

  function cargar() {
    var texto = null;
    try { texto = localStorage.getItem(CLAVE); } catch (e) { soloLectura = true; }
    if (!texto) return L.estadoInicial();
    try { return L.validar(JSON.parse(texto)); } catch (e) {
      // No se pisa lo guardado: se conserva una copia antes de empezar de cero.
      try { localStorage.setItem(CLAVE + ':danado', texto); } catch (e2) { soloLectura = true; }
      alert('No pude leer tus datos guardados. Dejé una copia sin tocar. Importa tu último respaldo.');
      return L.estadoInicial();
    }
  }

  /* Aplica un cambio sobre el estado más reciente y lo guarda. */
  function cambiar(fn, sinMarcar) {
    var copia = JSON.parse(JSON.stringify(estado));
    fn(copia);
    if (!sinMarcar && !copia.pendienteDesde) copia.pendienteDesde = hoy();
    try {
      if (soloLectura) throw new Error('sin almacenamiento');
      localStorage.setItem(CLAVE, JSON.stringify(copia));
    } catch (e) {
      alert('No se pudo guardar en el celular. El cambio NO quedó registrado.');
      return false;
    }
    estado = copia;
    pintar();
    return true;
  }

  function nuevoId(prefijo) {
    return prefijo + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  function crear(etiqueta, clase, texto) {
    var n = document.createElement(etiqueta);
    if (clase) n.className = clase;
    if (texto !== undefined) n.textContent = texto;
    return n;
  }

  function fila(titulo, detalle, valor, alTocar, clase) {
    var li = crear('li', clase);
    var caja = crear(alTocar ? 'button' : 'div', 'fila');
    if (alTocar) { caja.type = 'button'; caja.addEventListener('click', alTocar); }
    var izquierda = crear('span', '', titulo);
    if (detalle) izquierda.appendChild(crear('small', '', detalle));
    caja.appendChild(izquierda);
    caja.appendChild(crear('b', '', valor));
    li.appendChild(caja);
    return li;
  }

  function filaCompra(c) {
    var detalle = c.cantidad + ' × ' + L.pesos(c.precio) + (c.hora ? ' · ' + c.hora.slice(0, 5) : '');
    return fila(c.nombre, detalle, L.pesos(L.subtotal(c)), function () { abrirCompra(c); });
  }

  function vaciar(nodo, textoVacio) {
    nodo.textContent = '';
    if (textoVacio) nodo.appendChild(crear('li', 'suave', textoVacio));
  }

  function fechaLarga(fecha) {
    var d = new Date(Number(fecha.slice(0, 4)), Number(fecha.slice(5, 7)) - 1, Number(fecha.slice(8)));
    return d.toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
  }

  function fechaElegida() {
    var v = $('fecha').value;
    return L.esFecha(v) ? v : hoy();
  }

  function pintarCabecera() {
    var mes = L.mesDe(hoy());
    var compras = L.comprasDelMes(estado, mes);
    $('cab-etiqueta').textContent = 'Te cobrarán en ' + L.nombreMes(mes);
    $('cab-total').textContent = L.pesos(L.sumar(compras));
    $('cab-detalle').textContent = 'Del 1 al ' + L.diasDelMes(mes) + ' · ' + L.unidades(compras) + ' unidades';
    $('aviso-respaldo').hidden = !L.necesitaRespaldo(estado, hoy());
  }

  function pintarPedir() {
    if (!fechaManual) $('fecha').value = hoy();
    var fecha = fechaElegida();
    var esHoy = fecha === hoy();
    $('nota-fecha').hidden = esHoy;
    $('nota-fecha').textContent = 'Estás anotando en otra fecha: ' + fechaLarga(fecha) + '.';
    $('cantidad').textContent = cantidad;

    var rejilla = $('botones');
    rejilla.textContent = '';
    L.productosOrdenados(estado).forEach(function (p) {
      var b = crear('button', 'producto');
      b.type = 'button';
      b.appendChild(crear('span', '', p.nombre));
      b.appendChild(crear('strong', '', L.pesos(p.precio)));
      b.addEventListener('click', function () { pedir(p.id); });
      rejilla.appendChild(b);
    });

    var delDia = L.comprasDelMes(estado, L.mesDe(fecha)).filter(function (c) { return c.fecha === fecha; });
    $('titulo-dia').textContent = (esHoy ? 'Pedido de hoy' : 'Pedido del día') + ': ' + L.pesos(L.sumar(delDia));
    var lista = $('lista-dia');
    vaciar(lista, delDia.length ? '' : 'Sin compras en esta fecha.');
    delDia.forEach(function (c) { lista.appendChild(filaCompra(c)); });
  }

  function pintarMes() {
    var compras = L.comprasDelMes(estado, mesVisto);
    var rango = L.rangoMes(mesVisto);
    $('mes-titulo').textContent = L.nombreMes(mesVisto);
    $('mes-rango').textContent = 'Del 1 al ' + Number(rango.hasta.slice(8)) + ' · ' + L.unidades(compras) + ' unidades';
    $('mes-total').textContent = L.pesos(L.sumar(compras));
    $('mes-despues').disabled = mesVisto >= L.mesDe(hoy()) &&
      !estado.compras.some(function (c) { return L.mesDe(c.fecha) > mesVisto; });
    $('mes-incompleto').hidden = !estado.incompletos[mesVisto];
    $('incompleto').checked = !!estado.incompletos[mesVisto];

    var r = L.compararCobro(estado, mesVisto);
    if (document.activeElement !== $('cobro')) $('cobro').value = r.cobrado === null ? '' : r.cobrado;
    var texto = 'Aún no has anotado el cobro de este mes.';
    if (r.cobrado !== null) {
      if (r.diferencia === 0) texto = '✅ Cuadra exacto: ' + L.pesos(r.cobrado) + '.';
      else if (r.diferencia > 0) texto = '⚠️ Te cobraron ' + L.pesos(r.diferencia) + ' más de lo registrado.';
      else texto = '⚠️ Te cobraron ' + L.pesos(-r.diferencia) + ' menos de lo registrado.';
    }
    $('cobro-resultado').textContent = texto;

    var resumen = $('resumen');
    vaciar(resumen, compras.length ? '' : 'Sin compras este mes.');
    L.porProducto(compras).forEach(function (p) {
      resumen.appendChild(fila(p.nombre, p.cantidad + ' unidades', L.pesos(p.total)));
    });

    var dias = $('dias');
    dias.textContent = '';
    L.porDia(compras).forEach(function (d) {
      var caja = crear('div', 'dia');
      var titulo = crear('h4');
      titulo.appendChild(crear('span', '', fechaLarga(d.fecha)));
      titulo.appendChild(crear('span', '', L.pesos(d.total)));
      var lista = crear('ul', 'lista');
      d.compras.forEach(function (c) { lista.appendChild(filaCompra(c)); });
      caja.appendChild(titulo);
      caja.appendChild(lista);
      dias.appendChild(caja);
    });
    $('csv').disabled = !compras.length;
  }

  function pintarProductos() {
    var lista = $('lista-productos');
    vaciar(lista);
    estado.productos.slice().sort(function (a, b) {
      return (b.activo - a.activo) || a.nombre.localeCompare(b.nombre, 'es');
    }).forEach(function (p) {
      lista.appendChild(fila(p.nombre, p.activo ? 'Toca para editar' : 'Desactivado', L.pesos(p.precio),
        function () { abrirProducto(p); }, p.activo ? '' : 'inactivo'));
    });
  }

  function pintar() {
    pintarCabecera();
    pintarPedir();
    pintarMes();
    pintarProductos();
    $('ultimo-respaldo').textContent = estado.ultimoRespaldo ?
      'Último respaldo: ' + fechaLarga(estado.ultimoRespaldo) + '.' : 'Todavía no has guardado respaldo.';
  }

  function mostrarMensaje(texto, deshacer) {
    porDeshacer = deshacer || null;
    $('mensaje-texto').textContent = texto;
    $('deshacer').hidden = !deshacer;
    $('mensaje').hidden = false;
    clearTimeout(temporizador);
    temporizador = setTimeout(function () { $('mensaje').hidden = true; porDeshacer = null; }, 6000);
  }

  function pedir(productoId) {
    var p = estado.productos.find(function (x) { return x.id === productoId; });
    if (!p) return;
    var fecha = fechaElegida();
    var compra = {
      id: nuevoId('c'), fecha: fecha, hora: fecha === hoy() ? L.horaLocal(new Date()) : '',
      productoId: p.id, nombre: p.nombre, precio: p.precio, cantidad: cantidad
    };
    var unidades = cantidad;
    cantidad = 1;
    if (!cambiar(function (e) { e.compras.push(compra); })) return;
    var donde = fecha === hoy() ? '' : ' en ' + fechaLarga(fecha);
    mostrarMensaje('Anotado: ' + unidades + ' × ' + p.nombre + donde, compra.id);
  }

  function abrirCompra(c) {
    compraEnEdicion = c.id;
    $('compra-nombre').textContent = c.nombre;
    $('compra-fecha').value = c.fecha;
    $('compra-cantidad').value = c.cantidad;
    $('compra-precio').value = c.precio;
    $('dlg-compra').showModal();
  }

  function abrirProducto(p) {
    productoEnEdicion = p ? p.id : null;
    $('producto-titulo').textContent = p ? 'Editar producto' : 'Nuevo producto';
    $('producto-nombre').value = p ? p.nombre : '';
    $('producto-precio').value = p ? p.precio : '';
    $('producto-activo').checked = p ? p.activo : true;
    $('dlg-producto').showModal();
  }

  /* Comparte el archivo si el celular lo permite; si no, lo descarga. */
  function entregar(nombre, contenido, tipo) {
    var archivo = new File([contenido], nombre, { type: tipo });
    if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
      return navigator.share({ files: [archivo] }).then(function () { return true; }, function (e) {
        if (e && e.name === 'AbortError') return false;
        descargar(archivo, nombre);
        return true;
      });
    }
    descargar(archivo, nombre);
    return Promise.resolve(true);
  }

  function descargar(archivo, nombre) {
    var a = crear('a');
    a.href = URL.createObjectURL(archivo);
    a.download = nombre;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
  }

  function respaldar() {
    var copia = Object.assign({}, estado, { ultimoRespaldo: hoy(), pendienteDesde: null });
    entregar('cafeteria-respaldo-' + hoy() + '.json', JSON.stringify(copia, null, 1), 'application/json')
      .then(function (hecho) {
        if (!hecho) return;
        cambiar(function (e) { e.ultimoRespaldo = hoy(); e.pendienteDesde = null; }, true);
        mostrarMensaje('Respaldo generado. Revisa que haya quedado guardado.');
      });
  }

  function verVista(nombre) {
    ['hoy', 'mes', 'productos', 'respaldo'].forEach(function (v) {
      $('vista-' + v).hidden = v !== nombre;
    });
    document.querySelectorAll('nav button').forEach(function (b) {
      b.classList.toggle('activa', b.dataset.vista === nombre);
    });
    window.scrollTo(0, 0);
  }

  document.querySelectorAll('nav button').forEach(function (b) {
    b.addEventListener('click', function () { verVista(b.dataset.vista); });
  });
  document.querySelectorAll('[data-cerrar]').forEach(function (b) {
    b.addEventListener('click', function () { b.closest('dialog').close(); });
  });

  $('fecha').addEventListener('change', function () {
    fechaManual = fechaElegida() !== hoy();
    pintarPedir();
  });
  $('menos').addEventListener('click', function () { cantidad = Math.max(1, cantidad - 1); $('cantidad').textContent = cantidad; });
  $('mas').addEventListener('click', function () { cantidad = Math.min(99, cantidad + 1); $('cantidad').textContent = cantidad; });

  $('deshacer').addEventListener('click', function () {
    var id = porDeshacer;
    if (!id) return;
    if (cambiar(function (e) { e.compras = e.compras.filter(function (c) { return c.id !== id; }); })) {
      mostrarMensaje('Compra deshecha.');
    }
  });

  $('mes-antes').addEventListener('click', function () { mesVisto = L.moverMes(mesVisto, -1); $('cobro').value = ''; pintarMes(); });
  $('mes-despues').addEventListener('click', function () { mesVisto = L.moverMes(mesVisto, 1); $('cobro').value = ''; pintarMes(); });

  $('form-cobro').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var texto = $('cobro').value.replace(/[$.,\s]/g, '');
    var mes = mesVisto;
    if (texto !== '' && (!/^\d+$/.test(texto) || Number(texto) > 100000000)) {
      alert('Escribe el valor solo con números, por ejemplo 250000.');
      return;
    }
    $('cobro').blur();
    cambiar(function (e) {
      if (texto === '') delete e.cobros[mes];
      else e.cobros[mes] = Number(texto);
    });
  });

  $('incompleto').addEventListener('change', function () {
    var marcado = this.checked, mes = mesVisto;
    cambiar(function (e) {
      if (marcado) e.incompletos[mes] = true;
      else delete e.incompletos[mes];
    });
  });

  $('csv').addEventListener('click', function () {
    entregar('cafeteria-' + mesVisto + '.csv', L.csvMes(estado, mesVisto), 'text/csv');
  });

  $('form-compra').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var fecha = $('compra-fecha').value;
    var n = Number($('compra-cantidad').value);
    var precio = Number($('compra-precio').value);
    if (!L.esFecha(fecha) || !Number.isInteger(n) || n < 1 || n > 99 || !Number.isInteger(precio) || precio < 0) {
      alert('Revisa la fecha, la cantidad y el valor.');
      return;
    }
    var id = compraEnEdicion;
    if (cambiar(function (e) {
      e.compras.forEach(function (c) {
        if (c.id !== id) return;
        if (c.fecha !== fecha) c.hora = '';
        c.fecha = fecha; c.cantidad = n; c.precio = precio;
      });
    })) $('dlg-compra').close();
  });

  $('compra-borrar').addEventListener('click', function () {
    var id = compraEnEdicion;
    if (!confirm('¿Borrar esta compra? No se puede deshacer.')) return;
    if (cambiar(function (e) { e.compras = e.compras.filter(function (c) { return c.id !== id; }); })) {
      $('dlg-compra').close();
    }
  });

  $('nuevo-producto').addEventListener('click', function () { abrirProducto(null); });

  $('form-producto').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var nombre = $('producto-nombre').value.trim();
    var precio = Number($('producto-precio').value);
    var activo = $('producto-activo').checked;
    var id = productoEnEdicion;
    if (!nombre || $('producto-precio').value === '' || !Number.isInteger(precio) || precio < 0) {
      alert('Escribe un nombre y un precio válido.');
      return;
    }
    var repetido = estado.productos.some(function (p) {
      return p.id !== id && p.nombre.toLocaleLowerCase('es') === nombre.toLocaleLowerCase('es');
    });
    if (repetido) { alert('Ya existe un producto con ese nombre.'); return; }
    if (cambiar(function (e) {
      var p = e.productos.find(function (x) { return x.id === id; });
      if (p) { p.nombre = nombre; p.precio = precio; p.activo = activo; }
      else e.productos.push({ id: nuevoId('p'), nombre: nombre, precio: precio, activo: activo });
    })) $('dlg-producto').close();
  });

  $('exportar').addEventListener('click', respaldar);
  $('aviso-boton').addEventListener('click', respaldar);

  $('archivo').addEventListener('change', function () {
    var archivo = this.files[0];
    this.value = '';
    if (!archivo) return;
    if (archivo.size > 5000000) { alert('El archivo es demasiado grande.'); return; }
    archivo.text().then(function (texto) {
      porImportar = L.validar(JSON.parse(texto));
      var nuevas = L.combinar(estado, porImportar).agregadas;
      $('importar-detalle').textContent = 'El archivo trae ' + porImportar.compras.length +
        ' compras; ' + nuevas + ' no están en este celular.';
      $('dlg-importar').showModal();
    }).catch(function (e) {
      alert('No se importó nada. ' + (e instanceof SyntaxError ? 'El archivo está dañado.' : e.message));
    });
  });

  $('importar-combinar').addEventListener('click', function () {
    var r = L.combinar(estado, porImportar);
    if (cambiar(function (e) { Object.assign(e, r.estado); })) {
      $('dlg-importar').close();
      mostrarMensaje('Listo: ' + r.agregadas + ' compras agregadas.');
    }
  });

  $('importar-reemplazar').addEventListener('click', function () {
    if (!confirm('Se borrará todo lo que hay en este celular (' + estado.compras.length +
        ' compras) y quedará solo lo del archivo. ¿Continuar?')) return;
    var nuevo = porImportar;
    if (cambiar(function (e) { Object.assign(e, nuevo); })) {
      $('dlg-importar').close();
      mostrarMensaje('Datos reemplazados.');
    }
  });

  // Si la app queda abierta de un día para otro, se actualiza al volver.
  document.addEventListener('visibilitychange', function () { if (!document.hidden) pintar(); });
  // Si hay otra pestaña abierta, no se pisan los cambios.
  window.addEventListener('storage', function (ev) {
    if (ev.key === CLAVE) { estado = cargar(); pintar(); }
  });

  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');

  pintar();
})();

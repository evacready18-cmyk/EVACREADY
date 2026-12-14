import React from 'react'
import { Html5Qrcode } from 'html5-qrcode'
import '../css/evacmanage.css'
import { activateResidentAtCenter, deactivateResidentFromCenter, deleteEvacueeRecord, getResidentProfileByIdNumber, getUserProfile, subscribeToActiveEvacuees, subscribeToEvacuationCenters } from '../../../services/firebase.js'
import { BARANGAYS } from '../../data/barangays.js'

function formatCheckInDate(timestamp) {
  if (timestamp && typeof timestamp.toDate === 'function') {
    return timestamp.toDate().toLocaleString()
  }
  return 'Just checked in'
}

function timestampDate(timestamp) {
  return timestamp && typeof timestamp.toDate === 'function'
    ? timestamp.toDate().toISOString().slice(0, 10)
    : ''
}

function formatCheckOutDate(timestamp, status) {
  if (timestamp && typeof timestamp.toDate === 'function') {
    return timestamp.toDate().toLocaleString()
  }
  return status === 'Active' ? 'Still checked in' : 'Not recorded'
}

function EvacManagePage({ barangay = '' }) {
  const [evacuees, setEvacuees] = React.useState([])
  const [centers, setCenters] = React.useState([])
  const [search, setSearch] = React.useState('')
  const [dateFilter, setDateFilter] = React.useState('')
  const [barangayFilter, setBarangayFilter] = React.useState('')
  const [isScannerOpen, setIsScannerOpen] = React.useState(false)
  const [selectedCenterId, setSelectedCenterId] = React.useState('')
  const [manualCode, setManualCode] = React.useState('')
  const [scannerError, setScannerError] = React.useState('')
  const [isProcessingScan, setIsProcessingScan] = React.useState(false)
  const [deletingId, setDeletingId] = React.useState('')

  React.useEffect(() => subscribeToActiveEvacuees({ barangay }, setEvacuees), [barangay])
  React.useEffect(() => subscribeToEvacuationCenters(setCenters), [])

  const availableCenters = React.useMemo(() => centers.filter((center) => Number(center.availableSlots) > 0), [centers])

  React.useEffect(() => {
    if (!selectedCenterId || !availableCenters.some((center) => center.id === selectedCenterId)) {
      setSelectedCenterId(availableCenters[0]?.id || '')
    }
  }, [availableCenters, selectedCenterId])

  const closeScanner = () => {
    setIsScannerOpen(false)
    setScannerError('')
    setManualCode('')
  }

  const handleDelete = async (evacuee) => {
    if (!window.confirm(`Remove ${evacuee.residentName || 'this resident'} from the evacuees list? Their visit history will be kept.`)) return
    setDeletingId(evacuee.id)
    try {
      await deleteEvacueeRecord(evacuee.id)
    } catch (error) {
      alert(`Unable to remove evacuee record: ${error.message}`)
    } finally {
      setDeletingId('')
    }
  }

  const updateResidentCheckIn = async (residentUid, resident) => {
    const sameBarangay = resident?.barangay?.trim().toLowerCase() === barangay.trim().toLowerCase()
    if (!resident || resident.role !== 'user' || !sameBarangay) {
      throw new Error('This resident does not belong to your designated barangay.')
    }
    const isCheckedIn = resident.status === 'Active'
    if (isCheckedIn) {
      await deactivateResidentFromCenter(residentUid)
    } else {
      if (!selectedCenterId) {
        throw new Error('No evacuation center has available slots for check-in.')
      }
      await activateResidentAtCenter(selectedCenterId, residentUid)
    }
    closeScanner()
    alert(`${resident.name || 'Resident'} has been checked ${isCheckedIn ? 'out' : 'in'} successfully.`)
  }

  const handleScannedResident = async (value) => {
    const residentUid = value.trim()
    if (!residentUid || isProcessingScan) return

    setIsProcessingScan(true)
    try {
      await updateResidentCheckIn(residentUid, await getUserProfile(residentUid))
    } catch (error) {
      setScannerError(error.message)
    } finally {
      setIsProcessingScan(false)
    }
  }

  const handleManualIdNumber = async () => {
    const idNumber = manualCode.trim()
    if (!idNumber || isProcessingScan) return

    setIsProcessingScan(true)
    setScannerError('')
    try {
      const resident = await getResidentProfileByIdNumber(idNumber)
      if (!resident) throw new Error('No resident was found with this ID number.')
      await updateResidentCheckIn(resident.uid, resident)
    } catch (error) {
      setScannerError(error.message)
    } finally {
      setIsProcessingScan(false)
    }
  }

  React.useEffect(() => {
    if (!isScannerOpen) return undefined
    const scanner = new Html5Qrcode('staff-qr-reader')
    let isActive = true

    scanner.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: { width: 220, height: 220 } },
      async (decodedText) => {
        scanner.pause(true)
        await handleScannedResident(decodedText)
      },
      () => {},
    ).catch(() => {
      if (isActive) setScannerError('Camera access is unavailable. Enter the QR code value manually below.')
    })

    return () => {
      isActive = false
      if (scanner.isScanning) scanner.stop().catch(() => {})
    }
  }, [isScannerOpen, selectedCenterId, barangay])

  const filteredEvacuees = React.useMemo(() => {
    const query = search.trim().toLowerCase()
    return evacuees.filter((evacuee) => {
      const matchesDate = !dateFilter || timestampDate(evacuee.checkedInAt) === dateFilter
      const matchesBarangay = !barangayFilter || evacuee.barangay === barangayFilter
      const matchesSearch = !query ||
        evacuee.residentName.toLowerCase().includes(query) ||
        evacuee.barangay.toLowerCase().includes(query) ||
        evacuee.centerName.toLowerCase().includes(query) ||
        evacuee.phone.toLowerCase().includes(query)
      return matchesDate && matchesBarangay && matchesSearch
    })
  }, [evacuees, search, dateFilter, barangayFilter])

  const heading = barangay ? `Evacuees - ${barangay}` : 'All Evacuees'

  return (
    <div className="evacmanage-page">
      <div className="evacmanage-header">
        <div className="evacmanage-title">
          <h2>{heading}</h2>
          <p>Resident check-in and check-out records for evacuation centers.</p>
        </div>
        {barangay && <button className="scan-qr-btn" type="button" onClick={() => setIsScannerOpen(true)}>Scan Resident QR</button>}
        <div className="evacmanage-search">
          <input type="search" placeholder="Search evacuees..." value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
        {!barangay && <select className="evacmanage-barangay-filter" value={barangayFilter} onChange={(event) => setBarangayFilter(event.target.value)} aria-label="Filter evacuees by barangay">
          <option value="">All barangays</option>
          {BARANGAYS.map((barangayName) => <option key={barangayName} value={barangayName}>{barangayName}</option>)}
        </select>}
        <input type="date" value={dateFilter} onChange={(event) => setDateFilter(event.target.value)} aria-label="Filter evacuees by check-in date" />
      </div>
      <div className="evacuees-card">
        <table className="detail-table">
          <thead>
            <tr><th>RESIDENT</th><th>CONTACT NUMBER</th><th>BARANGAY</th><th>EVACUATION CENTER</th><th>CHECK-IN TIME</th><th>CHECK-OUT TIME</th><th>STATUS</th>{barangay && <th>ACTION</th>}</tr>
          </thead>
          <tbody>
            {filteredEvacuees.map((evacuee) => (
              <tr key={evacuee.id} className="row-evacuated">
                <td>{evacuee.residentName}</td>
                <td>{evacuee.phone || 'Not provided'}</td>
                <td>{evacuee.barangay}</td>
                <td>{evacuee.centerName}</td>
                <td>{formatCheckInDate(evacuee.checkedInAt)}</td>
                <td>{formatCheckOutDate(evacuee.checkedOutAt, evacuee.status)}</td>
                <td><span className={`status-pill ${evacuee.status === 'Active' ? 'status-evacuated' : 'status-discharged'}`}>{evacuee.status}</span></td>
                {barangay && <td><button className="evacuee-delete-btn" type="button" disabled={Boolean(deletingId) || evacuee.status !== 'Checked out'} title={evacuee.status !== 'Checked out' ? 'Check out this resident before removing the record.' : 'Remove this record'} aria-label={`Delete evacuee record for ${evacuee.residentName}`} onClick={() => handleDelete(evacuee)}>{deletingId === evacuee.id ? 'Deleting...' : 'Delete'}</button></td>}
              </tr>
            ))}
            {!filteredEvacuees.length && <tr><td colSpan={barangay ? 8 : 7} className="no-data">No evacuee records found{barangay ? ` in ${barangay}` : ''}.</td></tr>}
          </tbody>
        </table>
        <div className="table-footer"><span>Showing {filteredEvacuees.length} evacuee records</span></div>
      </div>
      {isScannerOpen && <div className="qr-scanner-overlay" onClick={closeScanner}>
        <section className="qr-scanner-modal" onClick={(event) => event.stopPropagation()}>
          <div className="qr-scanner-header"><h3>Scan Resident QR</h3><button type="button" onClick={closeScanner} aria-label="Close QR scanner">x</button></div>
          <label className="qr-scanner-label">Evacuation center
            <select value={selectedCenterId} onChange={(event) => setSelectedCenterId(event.target.value)} disabled={isProcessingScan}>
              {!availableCenters.length && <option value="">No centers with available slots</option>}
              {availableCenters.map((center) => <option key={center.id} value={center.id}>{center.name} ({center.availableSlots} slots)</option>)}
            </select>
          </label>
          <div id="staff-qr-reader" className="qr-reader" />
          <label className="qr-scanner-label">Manual resident ID number
            <input type="text" value={manualCode} onChange={(event) => setManualCode(event.target.value)} placeholder="Enter the resident ID number" disabled={isProcessingScan} />
          </label>
          {scannerError && <p className="qr-scanner-error">{scannerError}</p>}
          <div className="qr-scanner-actions"><button type="button" onClick={closeScanner} disabled={isProcessingScan}>Cancel</button><button type="button" onClick={handleManualIdNumber} disabled={!manualCode.trim() || isProcessingScan}>{isProcessingScan ? 'Processing...' : 'Check in / out'}</button></div>
        </section>
      </div>}
    </div>
  )
}

export default EvacManagePage
